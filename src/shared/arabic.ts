/**
 * Arabic that matches how people actually type.
 *
 * The same word is written with or without hamza, with ta marbuta or ha, with
 * alef maqsura or ya, and almost never with the tashkeel it is printed with.
 * Search folds all of that away before comparing, so «الرحمن» finds
 * «الرَّحْمَٰن» and «صلاة» finds «صلاه».
 */
const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g

/**
 * الأرقام الهندية (٠١٢٣٤٥٦٧٨٩) والفارسية (۰۱۲۳۴۵۶۷۸۹).
 *
 * الواجهة بتعرض الأرقام هندية، فاللي بيكتب رقم في البحث بيكتبه زي ما شايفه.
 * من غير التحويل ده الرقم بيتشال خالص في `foldForSearch` (اللي بيسيب الحروف
 * والأرقام اللاتينية بس)، فالبحث برقم حديث بيطلع فاضي.
 */
const ARABIC_INDIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g

const toAsciiDigit = (digit: string): string => {
  const code = digit.charCodeAt(0)
  return String(code - (code >= 0x06f0 ? 0x06f0 : 0x0660))
}

export function normaliseArabic(input: string): string {
  return input
    .replace(TASHKEEL, '')
    .replace(ARABIC_INDIC_DIGITS, toAsciiDigit)
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/** Letters only, so a query matches inside a word regardless of punctuation. */
export function foldForSearch(input: string): string {
  return normaliseArabic(input).replace(/[^\u0621-\u064A0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * النص من غير تشكيل — للقراءة السريعة أو لمن يفضّل المصحف بلا حركات.
 *
 * بيشيل الحركات والتنوين والشدة والسكون والمدّة والألف الخنجرية ورموز الوقف
 * وعلامات التحزيب، وبيسيب الحروف والأرقام ورموز الآيات (۝) زي ما هي.
 * مابيغيّرش أي حرف — بس بيشيل العلامات اللي فوقه.
 */
const TASHKEEL_ONLY = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g

export function stripTashkeel(input: string): string {
  return String(input ?? '').replace(TASHKEEL_ONLY, '')
}

/**
 * نفس الشيء لكن بيسيب علامات الوقف (U+06D6–U+06DC) مكانها.
 *
 * الوقف جزء من المصحف زي التشكيل، مش زينة: «لا» و«م» بيغيّروا المعنى لو
 * اتشالوا. فمفتاح التشكيل بيشيل الحركات وبيسيب الوقف ظاهر.
 */
const TASHKEEL_WITHOUT_WAQF = /[\u0610-\u061A\u064B-\u065F\u0670\u06DF-\u06E8\u06EA-\u06ED]/g

export function stripTashkeelKeepingWaqf(input: string): string {
  return String(input ?? '').replace(TASHKEEL_WITHOUT_WAQF, '')
}

/**
 * مطابقة أسماء عربية متسامحة: بتقبل اختلاف الهمزات (احمد/أحمد)، والمسافات
 * (عبدالله/عبد الله)، وحرف واحد مقلوب أو ناقص (كاسب/كساب).
 */
export function matchArabicName(haystack: string, needle: string): boolean {
  const h = normaliseArabic(haystack).replace(/\s+/g, '')
  const n = normaliseArabic(needle).replace(/\s+/g, '')
  if (!n) return true
  if (h.includes(n)) return true
  if (Math.abs(h.length - n.length) > 1) {
    if (n.length !== h.length) return false
  }
  let i = 0
  let j = 0
  let diff = 0
  while (i < h.length && j < n.length) {
    if (h[i] === n[j]) {
      i++
      j++
      continue
    }
    diff++
    if (diff > 1) break
    if (h.length > n.length) i++
    else if (h.length < n.length) j++
    else {
      i++
      j++
    }
  }
  if (diff <= 1) return true
  if (n.length === h.length) {
    const a = h.split('')
    for (let k = 0; k < a.length - 1; k++) {
      if (a[k] === n[k]) continue
      ;[a[k], a[k + 1]] = [a[k + 1], a[k]]
      if (a.join('') === n) return true
      ;[a[k], a[k + 1]] = [a[k + 1], a[k]]
    }
  }
  return false
}
