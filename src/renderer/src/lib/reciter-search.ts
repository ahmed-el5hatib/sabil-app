import { matchArabicName, normaliseArabic } from '../../../shared/arabic'

export interface ReciterEntry {
  id: string
  name: string
  rewaya: string
  style: string
  suras: number
}

/**
 * بحث القرّاء.
 *
 * المشكلة اللي بيحلها: ٢٤٦ قارئ في قائمة واحدة، والاسم بيتكتب بأكثر من شكل.
 * matchArabicName من الكور بتقبل الهمزات (احمد/أحمد)، والمسافات
 * (عبدالله/عبد الله)، وحرف واحد مقلوب أو ناقص (كاسب/كساب)، فالبحث بيلاقي
 * القارئ مهما كتبه.
 */
/** الاسم ممكن يتكتب كلمة واحدة أو أكتر، والغلطة بتبقى في جزء منه. */
function matchesName(name: string, needle: string): boolean {
  if (matchArabicName(name, needle)) return true
  if (name.split(/\s+/).some((word) => matchArabicName(word, needle))) return true
  const hay = normaliseArabic(name).replace(/\s+/g, '')
  const pin = normaliseArabic(needle).replace(/\s+/g, '')
  if (!pin || pin.length > hay.length) return false
  // نافذة بنفس طول الاسم المطلوب: بتسمح بحرف واحد مقلوب أو مغيّر في النص.
  for (let i = 0; i + pin.length <= hay.length; i++) {
    if (matchArabicName(hay.slice(i, i + pin.length), pin)) return true
  }
  return false
}

export function searchReciters<T extends ReciterEntry>(list: T[], query: string, limit = 60): T[] {
  const needle = query.trim()
  if (!needle) return list.slice(0, limit)
  const hits = list.filter(
    (entry) =>
      matchesName(entry.name, needle) ||
      matchArabicName(entry.rewaya, needle) ||
      matchArabicName(entry.style, needle)
  )
  // البحث بيرجّع كل النتايج المطابقة، عشان القارئ ما يتقصّش بره أول ٦٠.
  return hits
}
