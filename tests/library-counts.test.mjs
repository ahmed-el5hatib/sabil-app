/**
 * عدد الأحاديث بيتكتب بالوحدة وبالصيغة الصح، مش رقم سايح.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hadithCountLabel } from '../src/shared/library-core.ts'

test('العدد بيتكتب بصيغته العربية الصح', () => {
  assert.equal(hadithCountLabel(0), 'بدون أحاديث')
  assert.equal(hadithCountLabel(1), 'حديث واحد')
  assert.equal(hadithCountLabel(2), 'حديثان')
  assert.equal(hadithCountLabel(7), '٧ أحاديث')
  assert.equal(hadithCountLabel(10), '١٠ أحاديث')
  assert.equal(hadithCountLabel(11), '١١ حديثًا')
  assert.equal(hadithCountLabel(120), '١٢٠ حديث')
})

test('الأعداد اللي فيها ٥ بتتكتب بالحروف زي قاعدة الأرقام', () => {
  assert.equal(hadithCountLabel(5), 'خمسة أحاديث')
  assert.equal(hadithCountLabel(15), 'خمسة عشر حديثًا')
})
