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

/** أسماء خطوط QCF4 — خط لكل صفحة (٤٧) + خط البسملة/رأس السورة. */
export const QCF_FONT_FAMILIES: string[] = [
  'QCF4_Hafs_01',
  'QCF4_Hafs_02',
  'QCF4_Hafs_03',
  'QCF4_Hafs_04',
  'QCF4_Hafs_05',
  'QCF4_Hafs_06',
  'QCF4_Hafs_07',
  'QCF4_Hafs_08',
  'QCF4_Hafs_09',
  'QCF4_Hafs_10',
  'QCF4_Hafs_11',
  'QCF4_Hafs_12',
  'QCF4_Hafs_13',
  'QCF4_Hafs_14',
  'QCF4_Hafs_15',
  'QCF4_Hafs_16',
  'QCF4_Hafs_17',
  'QCF4_Hafs_18',
  'QCF4_Hafs_19',
  'QCF4_Hafs_20',
  'QCF4_Hafs_21',
  'QCF4_Hafs_22',
  'QCF4_Hafs_23',
  'QCF4_Hafs_24',
  'QCF4_Hafs_25',
  'QCF4_Hafs_26',
  'QCF4_Hafs_27',
  'QCF4_Hafs_28',
  'QCF4_Hafs_29',
  'QCF4_Hafs_30',
  'QCF4_Hafs_31',
  'QCF4_Hafs_32',
  'QCF4_Hafs_33',
  'QCF4_Hafs_34',
  'QCF4_Hafs_35',
  'QCF4_Hafs_36',
  'QCF4_Hafs_37',
  'QCF4_Hafs_38',
  'QCF4_Hafs_39',
  'QCF4_Hafs_40',
  'QCF4_Hafs_41',
  'QCF4_Hafs_42',
  'QCF4_Hafs_43',
  'QCF4_Hafs_44',
  'QCF4_Hafs_45',
  'QCF4_Hafs_46',
  'QCF4_Hafs_47',
  'QCF4_QBSML',
]

/** اسم ملف الخط على الـCDN. */
export function qcfFontFile(family: string): string {
  return family === 'QCF4_QBSML' ? 'QCF4_QBSML.woff2' : `${family}_W.woff2`
}
