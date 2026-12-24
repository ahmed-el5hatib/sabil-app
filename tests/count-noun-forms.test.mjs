/**
 * الأسماء اللي بتتعدّ في أكتر من شاشة لازم تطلع بصيغة واحدة.
 *
 * الشاشات كانت بتكتب الرقم وبعده الاسم على طول، فبيطلع «٣ دقيقة» و«٤ سورة»
 * و«٣ تسبيحة». الاختبار ده بيمسك الصيغ المشتركة والجُمَل اللي بتتكتب في
 * الإشعارات والتقارير.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  BOOK_FORMS,
  countPhrase,
  countPhraseSentence,
  HADITH_FORMS,
  HOUR_FORMS,
  MINUTE_FORMS,
  PAGE_FORMS,
  PART_FORMS,
  SURAH_FORMS,
  TASBIH_FORMS
} from '../src/shared/numerals.ts'
import { nextPrayerInfo } from '../src/shared/prayer.ts'

test('الدقائق: واحدة واتنين وجمع ومفرد', () => {
  assert.equal(countPhrase(1, MINUTE_FORMS), 'دقيقة واحدة')
  assert.equal(countPhrase(2, MINUTE_FORMS), 'دقيقتان')
  assert.equal(countPhrase(3, MINUTE_FORMS), '٣ دقائق')
  assert.equal(countPhrase(10, MINUTE_FORMS), '١٠ دقائق')
  assert.equal(countPhrase(11, MINUTE_FORMS), '١١ دقيقة')
  assert.equal(countPhrase(5, MINUTE_FORMS), 'خمس دقائق')
})

test('الساعات والسور والصفحات والتسبيحات', () => {
  assert.equal(countPhrase(1, HOUR_FORMS), 'ساعة واحدة')
  assert.equal(countPhrase(2, HOUR_FORMS), 'ساعتان')
  assert.equal(countPhrase(3, HOUR_FORMS), '٣ ساعات')
  assert.equal(countPhrase(3, SURAH_FORMS), '٣ سور')
  assert.equal(countPhrase(4, SURAH_FORMS), '٤ سور')
  assert.equal(countPhrase(12, SURAH_FORMS), '١٢ سورة')
  assert.equal(countPhrase(3, PAGE_FORMS), '٣ صفحات')
  assert.equal(countPhrase(7, TASBIH_FORMS), '٧ تسبيحات')
  assert.equal(countPhrase(0, TASBIH_FORMS), 'لا تسبيحة')
})

test('عدّاد الصلاة الجاي بيتكتب بصيغة سليمة', () => {
  // الدقايق من نص الليل، زي ما المحرك بيرجّعها.
  const schedule = {
    city: { id: 'cairo', name: 'القاهرة', country: 'مصر', lat: 30.04, lng: 31.24 },
    method: 'egypt',
    fajr: 5 * 60,
    sunrise: 6 * 60 + 20,
    dhuhr: 11 * 60 + 50,
    asr: 15 * 60 + 10,
    maghrib: 17 * 60 + 30,
    isha: 18 * 60 + 55
  }
  // ساعتين بالظبط قبل العصر.
  const twoHours = nextPrayerInfo(new Date(2026, 11, 24, 13, 10), schedule)
  assert.equal(twoHours.key, 'asr')
  assert.equal(twoHours.remainingLabel, 'ساعتان')
  // ٣ دقايق قبل العصر.
  const threeMin = nextPrayerInfo(new Date(2026, 11, 24, 15, 7), schedule)
  assert.equal(threeMin.remainingLabel, '٣ دقائق')
  // ١١ دقيقة قبل العصر.
  const elevenMin = nextPrayerInfo(new Date(2026, 11, 24, 14, 59), schedule)
  assert.equal(elevenMin.remainingLabel, '١١ دقيقة')
})

test('الأجزاء: صيغة صحيحة لكل عدد', () => {
  assert.equal(countPhrase(1, PART_FORMS), 'جزء واحد')
  assert.equal(countPhrase(2, PART_FORMS), 'جزءان')
  assert.equal(countPhrase(7, PART_FORMS), '٧ أجزاء')
  assert.equal(countPhrase(14, PART_FORMS), '١٤ جزءًا')
  assert.equal(countPhrase(30, PART_FORMS), '٣٠ جزءًا')
  assert.equal(countPhrase(60, PART_FORMS), '٦٠ جزءًا')
  // ٣٠ جزءًا من ٦٠٤ صفحة = ٢١ صفحة للجزء، و٧ أجزاء = ٨٧ صفحة للجزء.
  assert.equal(countPhrase(21, PAGE_FORMS), '٢١ صفحة')
  assert.equal(countPhrase(87, PAGE_FORMS), '٨٧ صفحة')
})

test('جملة فيها أكتر من عدد بتفضل بأسلوب واحد', () => {
  // ٥٧ فيه خمسة، فالاتنين بيتكتبوا بالحروف.
  assert.deepEqual(
    countPhraseSentence([
      { value: 57, forms: BOOK_FORMS },
      { value: 7360, forms: HADITH_FORMS }
    ]),
    ['سبعة وخمسون كتابًا', 'سبعة آلاف وثلاثمئة وستون حديثًا']
  )
  // من غير خمسة: أرقام زي باقي التطبيق.
  assert.deepEqual(
    countPhraseSentence([
      { value: 3, forms: BOOK_FORMS },
      { value: 96, forms: HADITH_FORMS }
    ]),
    ['٣ كتب', '٩٦ حديثًا']
  )
})
