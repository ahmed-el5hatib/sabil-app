/**
 * بيانات مصحف المدينة QCF4 (طبعة ١٤٤١هـ) صفحة-صفحة.
 *
 * كل صفحة فيها سطور، وكل سطر فيه كلمات. الكلمة الواحدة = حرف واحد في نطاق
 * الـPrivate Use Area بيترسم بخط الصفحة، ومعاه نصها المقروء ورقم آيتها
 * (verse_key) — يعني البحث والعلامات والورد بيشتغلوا من نفس البيانات دي.
 *
 * الملف ده أنواع وثوابت بس (مفيش استيراد ملفات) عشان يشتغل في أي بيئة.
 */
export type QcfWordType = 'word' | 'end' | 'surah_header' | 'bismillah' | 'quarter'

export type QcfWord = {
  code?: number
  char?: string
  font?: string
  type: QcfWordType
  verse_key?: string
  text?: string
  position?: number
  sura?: number
}

export type QcfLine = {
  line: number
  words: QcfWord[]
}

export type QcfSuraRef = {
  id: number
  name: string
  name_arabic: string
  verse_start: number
  verse_end: number
}

export type QcfPage = {
  page: number
  font: string
  surahs: QcfSuraRef[]
  lines: QcfLine[]
}

export const QCF_PAGE_COUNT = 604

/** عدد السطور في صفحة المصحف المدينة. */
export const QCF_LINES_PER_PAGE = 15

/** مفتاح الآية في البيانات: "سورة:آية". */
export function qcfVerseKey(sura: number, aya: number): string {
  return `${sura}:${aya}`
}

/** يفك مفتاح الآية؛ بيرجّع null لو الصيغة غلط. */
export function parseQcfVerseKey(key: string | undefined): { sura: number; aya: number } | null {
  if (!key) return null
  const m = /^(\d+):(\d+)$/.exec(key)
  if (!m) return null
  return { sura: Number(m[1]), aya: Number(m[2]) }
}
