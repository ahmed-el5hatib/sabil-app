/**
 * البحث بالأرقام: الواجهة بتعرض الأرقام هندية (٠١٢٣٤٥٦٧٨٩)، فاللي بيكتب رقم
 * في البحث بيكتبه بالشكل اللي شايفه. لازم الرقم يوصل للنص اللي فيه أرقام
 * لاتينية زي ما هو، مش يتشال في الطريق.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normaliseArabic, foldForSearch } from '../src/shared/arabic.ts'
import { indexHadithFile, searchHadithIndex } from '../src/shared/library-core.ts'

test('رقم مكتوب بالأرقام الهندية بيتحوّل للاتينية في البحث', () => {
  assert.equal(foldForSearch('٦٠٤'), '604')
  assert.equal(foldForSearch('حديث ١٢٣'), 'حديث 123')
})

test('الأرقام الهندية بتتحوّل كمان في التطبيع العام', () => {
  assert.equal(normaliseArabic('صفحة ٣'), 'صفحه 3')
  assert.equal(normaliseArabic('٢٠٢٦'), '2026')
})

test('الأرقام الفارسية (۰۱۲۳۴۵۶۷۸۹) بتتحوّل زي الهندية', () => {
  assert.equal(foldForSearch('۱۲۳'), '123')
})

test('البحث عن حديث برقمه بالأرقام الهندية بيلاقيه', () => {
  const book = indexHadithFile('bukhari', {
    title: 'صحيح البخاري',
    chapters: { 1: 'بدء الوحي' },
    hadiths: [
      { n: 1, book: 1, text: 'إنما الأعمال بالنيات' },
      { n: 123, book: 1, text: 'حديث رقم ١٢٣ في كتاب العلم' }
    ]
  })
  const found = searchHadithIndex(book, '١٢٣')
  assert.equal(found.total, 1)
  assert.equal(found.hits[0].n, 123)
})

test('البحث بالرقم اللاتيني بيلاقي نفس الحديث', () => {
  const book = indexHadithFile('bukhari', {
    title: 'صحيح البخاري',
    chapters: { 1: 'بدء الوحي' },
    hadiths: [{ n: 123, book: 1, text: 'حديث رقم ١٢٣ في كتاب العلم' }]
  })
  assert.equal(searchHadithIndex(book, '123').total, 1)
})
