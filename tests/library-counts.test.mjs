/**
 * عدد الأحاديث بيتكتب بالوحدة وبالصيغة الصح، مش رقم سايح.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hadithCountLabel, proseMatchLabel } from '../src/shared/library-core.ts'

test('العدد بيتكتب بصيغته العربية الصح', () => {
  assert.equal(hadithCountLabel(0), 'بدون أحاديث')
  assert.equal(hadithCountLabel(1), 'حديث واحد')
  assert.equal(hadithCountLabel(2), 'حديثان')
  assert.equal(hadithCountLabel(7), '٧ أحاديث')
  assert.equal(hadithCountLabel(10), '١٠ أحاديث')
  assert.equal(hadithCountLabel(11), '١١ حديثًا')
  assert.equal(hadithCountLabel(120), '١٢٠ حديثًا')
  assert.equal(hadithCountLabel(436), '٤٣٦ حديثًا')
})

test('الأعداد اللي فيها ٥ بتتكتب بالحروف زي قاعدة الأرقام', () => {
  assert.equal(hadithCountLabel(5), 'خمسة أحاديث')
  assert.equal(hadithCountLabel(15), 'خمسة عشر حديثًا')
})

// سطر نتايج البحث في نصوص المكتبة: أرقام هندية زي باقي التطبيق.
test('سطر نتايج البحث بيستخدم الأرقام الهندية', () => {
  assert.equal(proseMatchLabel(0), 'مفيش موضع فيه الكلمات دي.')
  assert.equal(proseMatchLabel(1), '١ موضع فيه الكلمات دي.')
  assert.equal(proseMatchLabel(4), '٤ موضع فيه الكلمات دي.')
  assert.equal(proseMatchLabel(12), '١٢ موضع فيه الكلمات دي.')
})

test('الرقم اللي فيه خمسة بيتكتب بالحروف زي باقي التطبيق', () => {
  assert.equal(proseMatchLabel(5), 'خمسة موضع فيه الكلمات دي.')
  assert.equal(proseMatchLabel(25), 'خمسة وعشرون موضع فيه الكلمات دي.')
})
