/**
 * `arabicCount` و`countPhrase` لازم يحسبوا بنفس الطريقة.
 *
 * الشاشتين كانوا بيعرضوا «٥ أيام» و«٥ صفحات» لأن `arabicCount` كانت بتكتب
 * الرقم على طول، بينما قاعدة الخمسة في التطبيق بتقول إن الرقم اللي فيه ٥
 * بيتكتب بالحروف. الاختبار ده بيمنع رجوع الفرق تاني.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arabicCount, countPhrase, PAGE_FORMS } from '../src/shared/numerals.ts'

const DAYS = { one: 'يوم واحد', two: 'يومين', few: 'أيام', many: 'يومًا', masculine: true }
const PRAYER_MARKS = {
  one: 'صلاة واحدة مسجّلة',
  two: 'صلاتين مسجلتين',
  few: 'صلوات مسجّلة',
  many: 'صلاة مسجّلة'
}

test('arabicCount بتتبع نفس قاعدة countPhrase', () => {
  for (let n = 1; n <= 30; n += 1) {
    assert.equal(arabicCount(n, PAGE_FORMS), countPhrase(n, PAGE_FORMS), `n=${n}`)
  }
})

test('الرقم اللي فيه خمسة بيتكتب بالحروف', () => {
  assert.equal(arabicCount(5, DAYS), 'خمسة أيام')
  assert.equal(arabicCount(5, PAGE_FORMS), 'خمس صفحات')
  assert.equal(arabicCount(15, DAYS), 'خمسة عشر يومًا')
  assert.equal(arabicCount(25, DAYS), 'خمسة وعشرون يومًا')
  // واللي مفيهوش خمسة بيفضل رقم.
  assert.equal(arabicCount(3, DAYS), '٣ أيام')
  // المؤنّث بيسيب التاء من الرقم.
  assert.equal(arabicCount(5, { one: 'صفحة واحدة', two: 'صفحتان', few: 'صفحات', many: 'صفحة' }), 'خمس صفحات')
  assert.equal(arabicCount(12, DAYS), '١٢ يومًا')
})

test('الصفر بيفضل رقم في سطور الإحصاء', () => {
  assert.equal(arabicCount(0, DAYS), '٠ يومًا')
  assert.equal(arabicCount(0, PAGE_FORMS), '٠ صفحة')
})

test('العلامات في الإعدادات بتتقري صح', () => {
  assert.equal(arabicCount(1, PRAYER_MARKS), 'صلاة واحدة مسجّلة')
  assert.equal(arabicCount(2, PRAYER_MARKS), 'صلاتين مسجلتين')
  assert.equal(arabicCount(3, PRAYER_MARKS), '٣ صلوات مسجّلة')
  assert.equal(arabicCount(11, PRAYER_MARKS), '١١ صلاة مسجّلة')
})
