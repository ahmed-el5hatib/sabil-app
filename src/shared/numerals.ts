/**
 * Single source of truth for numbers in Arabic across Desktop and Android.
 *
 * Follows docs/arabic-numbers.md strictly:
 * 1. Every user-facing digit is Arabic-Indic (٠١٢٣٤٥٦٧٨٩), decimal separator is
 *    ٫ (U+066B), and trailing zeros are stripped.
 * 2. Positions, identifiers, timestamps, and code lengths keep digits.
 * 3. Counts in a sentence spell out numbers containing 5 (because ٥ reads like
 *    ٠ at body size); every other count keeps digits.
 * 4. One sentence, one style: if any count in a sentence spells out, all counts
 *    in that sentence spell out too.
 * 5. Gender follows the counted noun (نسخة، صفحة، آية، سورة، حلقة، سلسلة = feminine).
 */

export const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'
export const ARABIC_DECIMAL = '\u066B'

/** Convert ASCII digits 0–9 to Arabic-Indic ٠–٩. */
export function toArabicDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_DIGITS[Number(digit)])
}

/**
 * أي رقم مش منتهي (NaN أو Infinity) بيتحسب صفر.
 *
 * من غيرها `Math.round(NaN)` بيفضل NaN، و`toArabicDigits` بتحوّله نص «NaN»
 * اللي بيطلع في الواجهة وسط جملة عربية. الحاصل ده مش رقم، فالتطبيق بيعرض صفر.
 */
function finite(value: number): number {
  return Number.isFinite(value) ? value : 0
}

/**
 * Format a numeric value with Arabic-Indic digits, Arabic decimal separator ٫,
 * and no trailing zeros (e.g. 3.0 -> ٣, 0.75 -> ٠٫٧٥, 1.50 -> ١٫٥).
 */
export function formatDecimal(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return '٠'
  const rounded = Number(value.toFixed(maxDecimals))
  const text = Object.is(rounded, -0) ? '0' : String(rounded)
  return toArabicDigits(text).replace('.', ARABIC_DECIMAL)
}

/** True when a rendered string is purely a digit/numeric run (safe for dir="ltr"). */
export function isDigitRun(text: string): boolean {
  return /^[٠-٩0-9:٫.,–—\-/+×٪\s]+$/.test(text) && /[٠-٩0-9]/.test(text)
}

const NUMBER_WORDS: Record<string, number> = {
  واحد: 1,
  واحدة: 1,
  اثنان: 2,
  اثنين: 2,
  اثنتان: 2,
  ثلاثة: 3,
  ثلاث: 3,
  اربعة: 4,
  أربعة: 4,
  اربع: 4,
  أربع: 4,
  خمسة: 5,
  خمس: 5,
  ستة: 6,
  ست: 6,
  سبعة: 7,
  سبع: 7,
  ثمانية: 8,
  ثماني: 8,
  تسعة: 9,
  تسع: 9,
  عشرة: 10,
  عشر: 10,
  عشرون: 20,
  عشرين: 20,
  ثلاثون: 30,
  ثلاثين: 30,
  أربعون: 40,
  اربعون: 40,
  خمسون: 50,
  ستون: 60
}

/** Parse what the user types: ٥, 5, or «خمسة». */
export function fromArabicDigits(value: string): number {
  const text = String(value ?? '').trim()
  if (!text) return 0
  const word = NUMBER_WORDS[text]
  if (word) return word
  const western = text.replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
  const digits = western.replace(/[^0-9]/g, '')
  return digits ? Number(digits) : 0
}

const ONES = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة']
const TEENS = [
  'عشرة',
  'أحد عشر',
  'اثنا عشر',
  'ثلاثة عشر',
  'أربعة عشر',
  'خمسة عشر',
  'ستة عشر',
  'سبعة عشر',
  'ثمانية عشر',
  'تسعة عشر'
]
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون']
const HUNDREDS = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة']

function wordsUnderThousand(n: number, feminine: boolean): string {
  const unit = (value: number): string => {
    if (!feminine) return ONES[value]
    if (value === 1) return 'واحدة'
    if (value === 2) return 'اثنتان'
    return ONES[value]
  }
  if (n < 10) return unit(n)
  if (n < 20) return TEENS[n - 10]
  if (n < 100) {
    const tens = Math.floor(n / 10)
    const rest = n % 10
    return rest === 0 ? TENS[tens] : `${unit(rest)} و${TENS[tens]}`
  }
  const hundreds = Math.floor(n / 100)
  const rest = n % 100
  return rest === 0 ? HUNDREDS[hundreds] : `${HUNDREDS[hundreds]} و${wordsUnderThousand(rest, feminine)}`
}

function words(n: number, feminine = false): string {
  if (n < 1000) return wordsUnderThousand(n, feminine)
  if (n < 1_000_000) {
    const thousands = Math.floor(n / 1000)
    const rest = n % 1000
    const thousandPart =
      thousands === 1
        ? 'ألف'
        : thousands === 2
          ? 'ألفان'
          : thousands <= 10
            ? `${ONES[thousands]} آلاف`
            : `${wordsUnderThousand(thousands, false)} ألفًا`
    return rest === 0 ? thousandPart : `${thousandPart} و${wordsUnderThousand(rest, feminine)}`
  }
  return toArabicDigits(n)
}

/** True when the rounded integer would display the digit ٥. */
export function hasFive(value: number): boolean {
  return String(Math.max(0, Math.round(finite(value)))).includes('5')
}

/**
 * Always spelled out in Arabic words.
 * Pass `feminine = true` for feminine nouns (نسخة، صفحة، آية، سورة، حلقة، سلسلة).
 */
export function countWords(value: number, feminine = false): string {
  return words(Math.max(0, Math.round(finite(value))), feminine)
}

/** Digits normally; spelled out in words when the number contains 5. */
export function count(value: number, feminine = false): string {
  const n = Math.max(0, Math.round(finite(value)))
  return hasFive(n) ? words(n, feminine) : toArabicDigits(n)
}

/**
 * Format multiple counts that belong to the same sentence ("One sentence, one style"):
 * if any count contains a 5 (or forceWords is true), all of them are spelled out;
 * otherwise all of them keep Arabic-Indic digits.
 */
export function countSentence(
  items: Array<{ value: number; feminine?: boolean }>,
  forceWords = false
): string[] {
  const spell = forceWords || items.some((entry) => hasFive(entry.value))
  return items.map((entry) => {
    const n = Math.max(0, Math.round(finite(entry.value)))
    return spell ? words(n, entry.feminine === true) : toArabicDigits(n)
  })
}

/**
 * عدد + الاسم اللي بعده بصيغة عربية سليمة.
 *
 * `count` بترجّع الرقم بس، والاسم بيفضل زي ما هو، فبيطلع «٥ صفحة» و«٢ آية».
 * القاعدة: ١ و٢ ليهم صيغة، ٣–١٠ جمع، ١١+ مفرد منصوب، والرقم نفسه بيتغيّر
 * مع الجمع (خمس صفحات مش خمسة صفحات).
 */
export interface CountForms {
  /** واحدة: «صفحة واحدة» */
  one: string
  /** اتنين: «صفحتان» */
  two: string
  /** ٣–١٠: «صفحات» */
  few: string
  /** ١١ وأكتر: «صفحة» */
  many: string
  /**
   * المعدود مذكّر؟ (أيام، دروس). الرقم من ٣ لـ١٠ بياخد التاء مع المذكّر
   * («خمسة أيام») وبيسيبها مع المؤنّث («خمس صفحات»).
   */
  masculine?: boolean
}

export function countPhrase(value: number, forms: CountForms): string {
  const n = Math.max(0, Math.round(finite(value)))
  if (n === 0) return `لا ${forms.many}`
  if (n === 1) return forms.one
  if (n === 2) return forms.two
  if (n <= 10) {
    // المؤنّث بيسيب التاء من الرقم («خمس صفحات»)، والمذكّر بياخدها («خمسة أيام»).
    const numeral = count(n, false)
    return `${forms.masculine ? numeral : numeral.replace(/ة$/, '')} ${forms.few}`
  }
  return `${count(n, true)} ${forms.many}`
}

/**
 * صيغ الأسماء اللي بتتعدّ في أكتر من شاشة، عشان الاسم يفضل زي بعضه في التطبيق
 * كله بدل ما كل ملف يكتب «دقيقة» و«سورة» لوحده.
 */
export const MINUTE_FORMS: CountForms = { one: 'دقيقة واحدة', two: 'دقيقتان', few: 'دقائق', many: 'دقيقة' }
export const HOUR_FORMS: CountForms = { one: 'ساعة واحدة', two: 'ساعتان', few: 'ساعات', many: 'ساعة' }
export const SURAH_FORMS: CountForms = { one: 'سورة واحدة', two: 'سورتان', few: 'سور', many: 'سورة' }
export const PAGE_FORMS: CountForms = { one: 'صفحة واحدة', two: 'صفحتان', few: 'صفحات', many: 'صفحة' }
export const TASBIH_FORMS: CountForms = { one: 'تسبيحة واحدة', two: 'تسبيحتان', few: 'تسبيحات', many: 'تسبيحة' }
export const PART_FORMS: CountForms = { one: 'جزء واحد', two: 'جزءان', few: 'أجزاء', many: 'جزءًا', masculine: true }
export const AYAH_FORMS: CountForms = { one: 'آية واحدة', two: 'آيتان', few: 'آيات', many: 'آية' }
export const BOOK_FORMS: CountForms = { one: 'كتاب واحد', two: 'كتابان', few: 'كتب', many: 'كتابًا', masculine: true }
export const HADITH_FORMS: CountForms = { one: 'حديث واحد', two: 'حديثان', few: 'أحاديث', many: 'حديثًا', masculine: true }

/**
 * نفس `countPhrase` لكن لجملة فيها أكتر من عدد: القاعدة «جملة واحدة، أسلوب
 * واحد» — لو أي عدد فيها فيه ٥ كلهم بيتكتبوا بالحروف، وإلا كلهم أرقام.
 */
export function countPhraseSentence(items: Array<{ value: number; forms: CountForms }>): string[] {
  const spell = items.some((entry) => hasFive(entry.value))
  return items.map(({ value, forms }) => {
    const n = Math.max(0, Math.round(finite(value)))
    if (n === 0) return `لا ${forms.many}`
    if (n === 1) return forms.one
    if (n === 2) return forms.two
    if (n <= 10) {
      const numeral = spell ? words(n, false) : toArabicDigits(n)
      return `${forms.masculine ? numeral : numeral.replace(/ة$/, '')} ${forms.few}`
    }
    return `${spell ? words(n, true) : toArabicDigits(n)} ${forms.many}`
  })
}

/**
 * Positions, page numbers, ayah numbers, juz numbers, and code lengths:
 * always Arabic-Indic digits, never words.
 */
export function pageNumber(value: number): string {
  return toArabicDigits(Math.max(0, Math.round(finite(value))))
}

export const positionNumber = pageNumber

/** Duration as m:ss or h:mm:ss in Arabic-Indic digits; empty for null/0. */
export function humanDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return ''
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (hours > 0) {
    return toArabicDigits(`${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`)
  }
  return toArabicDigits(`${minutes}:${String(rest).padStart(2, '0')}`)
}

/** Playback clock time (always displays ٠:٠٠ when at start or invalid, handles hours). */
export function clockTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '٠:٠٠'
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (hours > 0) {
    return toArabicDigits(`${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`)
  }
  return toArabicDigits(`${minutes}:${String(rest).padStart(2, '0')}`)
}

/**
 * File sizes in Arabic words with Arabic-Indic digits, Arabic decimal separator ٫,
 * and no trailing zeros (e.g. 512 -> ٥١٢ بايت, 3 MiB -> ٣ ميجا, 1.5 MiB -> ١٫٥ ميجا).
 */
export function humanBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024) return `${toArabicDigits(Math.round(bytes))} بايت`
  const units = ['كيلو', 'ميجا', 'جيجا']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  const formatted = value < 10 ? formatDecimal(value, 1) : toArabicDigits(Math.round(value))
  return `${formatted} ${units[unit]}`
}

export function humanSpeed(bytesPerSecond: number): string {
  if (!bytesPerSecond || !Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return ''
  return `${humanBytes(bytesPerSecond)}/ث`
}

/** Playback speed label: ٠٫٧٥, ١, ١٫٢٥, ١٫٥, ١٫٧٥, ٢ */
export function speedLabel(value: number): string {
  return formatDecimal(value, 2)
}

/** Percentage in Arabic-Indic digits with Arabic percent sign ٪. */
export function percentLabel(value: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(finite(value))))
  return `${toArabicDigits(clamped)}٪`
}

const AR_DATE = new Intl.DateTimeFormat('ar-EG', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  numberingSystem: 'latn'
})

export function todayLabel(now = new Date()): string {
  try {
    return toArabicDigits(AR_DATE.format(now))
  } catch {
    return toArabicDigits(now.toLocaleDateString('ar-EG'))
  }
}

/**
 * صيغة العدد مع المعدود: ١ يوم واحد، ٢ يومين، ٣–١٠ أيام، ١١+ يومًا.
 *
 * كانت بتكتب الرقم دايمًا، فـ«٥ أيام» بتعدّي من غير قاعدة الخمسة اللي التطبيق
 * بيمشي عليها. بقت بتفوّض لـ`countPhrase` عشان يبقى فيه حساب واحد للأعداد في
 * التطبيق كله، وبتسيب الصفر برقمه لأن ده سطر إحصاء مش جملة.
 */
export function arabicCount(value: number, forms: CountForms): string {
  const n = Math.max(0, Math.round(finite(value)))
  if (n === 0) return `${toArabicDigits(0)} ${forms.many}`
  return countPhrase(n, forms)
}
