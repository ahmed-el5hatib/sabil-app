/**
 * Single-source multi-book Library & Tafsir indexing/search helpers (zero Node fs deps).
 * Shared cleanly between Desktop (Node main process) and Android (WebView lazy asset loader).
 */
import { foldForSearch } from './arabic.js'
import { count, countPhrase, HADITH_FORMS } from './numerals.js'
import type {
  HadithBookId,
  LibraryBook,
  LibraryCatalogEntry,
  LibraryHadith,
  LibraryInfo,
  TafsirBookId,
  TafsirSearchHit
} from './types.js'

export const LIBRARY_CATALOG: LibraryCatalogEntry[] = [
  {
    id: 'bukhari',
    kind: 'hadith',
    title: 'صحيح البخاري',
    author: 'الإمام محمد بن إسماعيل البخاري',
    subtitle: 'الجامع المسند الصحيح كاملًا بترقيمه الأصلي'
  },
  {
    id: 'muslim',
    kind: 'hadith',
    title: 'صحيح مسلم',
    author: 'الإمام مسلم بن الحجاج النيسابوري',
    subtitle: 'المسند الصحيح كاملًا بترقيمه الأصلي'
  },
  {
    id: 'riyad-salihin',
    kind: 'hadith',
    title: 'رياض الصالحين',
    author: 'الإمام يحيى بن شرف النووي',
    subtitle: 'جامع الآداب والرقائق والأخلاق — ٢٠ كتابًا بعناوينها'
  },
  {
    id: 'bulugh-maram',
    kind: 'hadith',
    title: 'بلوغ المرام',
    author: 'الحافظ ابن حجر العسقلاني',
    subtitle: 'أحاديث الأحكام في العبادات والمعاملات — ١٦ كتابًا'
  },
  {
    id: 'adab-mufrad',
    kind: 'hadith',
    title: 'الأدب المفرد',
    author: 'الإمام محمد بن إسماعيل البخاري',
    subtitle: 'في البر والصلة والأخلاق والآداب الإسلامية'
  },
  {
    id: 'nawawi40',
    kind: 'hadith',
    title: 'الأربعون النووية',
    author: 'الإمام يحيى بن شرف النووي',
    subtitle: 'جوامع الكلم وأصول الدين التي لا غنى للمسلم عنها'
  },
  {
    id: 'tafsir-muyassar',
    kind: 'tafsir',
    title: 'التفسير الميسّر',
    author: 'نخبة من العلماء — مجمع الملك فهد',
    subtitle: 'تفسير واضح ومختصر لكل آيات القرآن'
  },
  {
    id: 'tafsir-saadi',
    kind: 'tafsir',
    title: 'تفسير السعدي',
    author: 'الشيخ عبد الرحمن بن ناصر السعدي',
    subtitle: 'تيسير الكريم الرحمن في تفسير كلام المنان'
  },
  {
    id: 'qisas-anbiya',
    kind: 'book',
    title: 'قصص الأنبياء',
    author: 'الإمام إسماعيل بن عمر بن كثير',
    subtitle: 'في أخبار الأنبياء عليهم السلام، من ويكي مصدر'
  },
  {
    id: 'tafsir-ibn-kathir',
    kind: 'tafsir',
    title: 'تفسير ابن كثير',
    author: 'الإمام إسماعيل بن عمر بن كثير',
    subtitle: 'تفسير القرآن العظيم بالمأثور'
  }
]

export const TAFSIR_BOOKS: Array<{ id: TafsirBookId; shortName: string; title: string; author: string }> = [
  { id: 'tafsir-muyassar', shortName: 'الميسّر', title: 'التفسير الميسّر', author: 'مجمع الملك فهد' },
  { id: 'tafsir-saadi', shortName: 'السعدي', title: 'تفسير السعدي', author: 'الشيخ عبد الرحمن السعدي' },
  { id: 'tafsir-ibn-kathir', shortName: 'ابن كثير', title: 'تفسير ابن كثير', author: 'الإمام ابن كثير' }
]

export interface RawHadithFile {
  id?: string
  title?: string
  author?: string
  source?: string
  edition?: string
  licence?: string
  sourceUrl?: string
  sectionCount?: number
  /** Optional Arabic chapter titles keyed by chapter/book number (e.g. Riyad al-Salihin, Bulugh al-Maram). */
  chapters?: Record<string, string>
  hadiths?: Array<{ n?: number; book?: number; text?: string }>
}

export interface IndexedHadith extends LibraryHadith {
  plain: string
}

export interface IndexedHadithBook {
  id: HadithBookId
  info: LibraryInfo
  chapters: Record<number, string>
  entries: IndexedHadith[]
}

export function indexHadithFile(id: HadithBookId, raw: RawHadithFile): IndexedHadithBook {
  const chapters: Record<number, string> = {}
  if (raw.chapters && typeof raw.chapters === 'object') {
    for (const [k, v] of Object.entries(raw.chapters)) {
      const num = Number(k)
      if (Number.isFinite(num) && typeof v === 'string' && v.trim()) {
        chapters[num] = v.trim()
      }
    }
  }
  const entries: IndexedHadith[] = (raw.hadiths ?? []).map((item) => {
    const text = String(item.text ?? '').trim()
    const book = Number(item.book ?? 0)
    return {
      n: Number(item.n ?? 0),
      book,
      text,
      chapterTitle: chapters[book],
      plain: foldForSearch(text)
    }
  })
  const meta = LIBRARY_CATALOG.find((c) => c.id === id)
  return {
    id,
    chapters,
    entries,
    info: {
      id,
      title: raw.title ?? meta?.title ?? id,
      author: raw.author ?? meta?.author ?? '',
      source: raw.source ?? 'fawazahmed0/hadith-api',
      edition: raw.edition ?? `ara-${id}`,
      licence: raw.licence ?? 'Unlicense',
      sourceUrl: raw.sourceUrl ?? '',
      count: entries.length,
      sections: raw.sectionCount ?? Object.keys(chapters).length
    }
  }
}

/**
 * عدد الأحاديث في كتاب أو باب، بالصيغة العربية الصح ومع الوحدة.
 *
 * الكارت في المكتبة كان بيعرض رقم لوحده تحت «كتاب ١»، فبيتقري كأنه رقم الكتاب
 * نفسه مش عدد أحاديثه. والأعداد اللي فيها ٥ بتتكتب بالحروف
 * (docs/arabic-numbers.md) لأن «٥» بتتقري «٠» على المقاس الصغير.
 */
export function hadithCountLabel(value: number): string {
  const n = Math.max(0, Math.round(Number(value) || 0))
  if (n === 0) return 'بدون أحاديث'
  // فوق الـ١٠ الاسم مفرد منصوب دايمًا: «٤٣٦ حديثًا» مش «٤٣٦ حديث».
  // الحد اللي كان على ١٠٠ هو اللي كان بيخلي أبواب صحيح مسلم بترجع «حديث».
  return countPhrase(n, HADITH_FORMS)
}

/**
 * سطر نتايج البحث في نصوص المكتبة.
 *
 * كان بيكتب `${proseHits.length}` على طول، فالرقم بيطلع لاتيني وسط جملة عربية
 * وكل التطبيق بيعرض أرقام هندية. `count` بتحافظ على نفس عُرف التطبيق (والقاعدة
 * بتاعة الخمسة بتتحسب جوّاها).
 */
/**
 * تقسيم نص نتيجة البحث لأجزاء، والجزء اللي طابق البحث بيتعلّم.
 *
 * النتيجة كانت بتتعرض كنص خام من غير أي علامة على الكلمة اللي طلبتها، فالمستخدم
 * بيدوّر بعينه على سبب ظهور الموضع. المطابقة بتتم على النص المطوي (من غير
 * تشكيل وبلا همزات) زي باقي البحث، وبعدين بنرجّع أماكنها في النص الأصلي.
 */
function foldWithMap(raw: string): { folded: string; map: number[] } {
  const map: number[] = []
  let folded = ''
  for (let index = 0; index < raw.length; index += 1) {
    // المسافة بتتشال في الطي (trim)، فبنحتفظ بيها هنا عشان البحث بكلمتين يطابق.
    const piece = /\s/.test(raw[index]) ? ' ' : foldForSearch(raw[index])
    for (const char of piece) {
      folded += char
      map.push(index)
    }
  }
  return { folded, map }
}

export function highlightSegments(
  text: string,
  needle: string
): Array<{ text: string; match: boolean }> {
  const raw = String(text ?? '')
  const target = foldForSearch(String(needle ?? ''))
  if (!target) return [{ text: raw, match: false }]

  const { folded, map } = foldWithMap(raw)
  if (!folded) return [{ text: raw, match: false }]

  const ranges: Array<{ start: number; end: number }> = []
  let from = 0
  for (;;) {
    const at = folded.indexOf(target, from)
    if (at === -1) break
    const start = map[at]
    const end = map[at + target.length - 1]
    if (start !== undefined && end !== undefined) {
      // ناخد التشكيل اللي بعد آخر حرف مطابق كمان، عشان التعليم ما يقطعش الحركة.
      let stop = end + 1
      while (stop < raw.length && !/\s/.test(raw[stop]) && foldForSearch(raw[stop]) === '') stop += 1
      ranges.push({ start, end: stop })
    }
    from = at + target.length
  }
  if (ranges.length === 0) return [{ text: raw, match: false }]

  const out: Array<{ text: string; match: boolean }> = []
  let cursor = 0
  for (const range of ranges) {
    if (range.start > cursor) out.push({ text: raw.slice(cursor, range.start), match: false })
    out.push({ text: raw.slice(range.start, range.end), match: true })
    cursor = range.end
  }
  if (cursor < raw.length) out.push({ text: raw.slice(cursor), match: false })
  return out
}

/**
 * مقتطف من نص طويل حوالين أول مطابقة.
 *
 * نتايج البحث جوه الكتب كانت بتاخد أول ١٤٠ حرف من الصفحة، فلو الكلمة في نص
 * الصفحة النتيجة بتظهر بمقتطف مالوش علاقة بالبحث. دلوقتي المقتطف بيبدأ قبل
 * المطابقة شوية، وبعلامة «…» على الجانب اللي اتقص.
 */
export function excerptAround(text: string, needle: string, maxLength = 140): string {
  const raw = String(text ?? '')
  const limit = Math.max(20, Math.round(maxLength))
  if (raw.length <= limit) return raw
  const target = foldForSearch(String(needle ?? ''))
  if (!target) return raw.slice(0, limit)
  const { folded, map } = foldWithMap(raw)
  const at = folded.indexOf(target)
  if (at === -1 || map[at] === undefined) return raw.slice(0, limit)
  const start = Math.max(0, map[at] - Math.floor(limit / 3))
  const end = Math.min(raw.length, start + limit)
  const body = raw.slice(start, end).trim()
  return `${start > 0 ? '…' : ''}${body}${end < raw.length ? '…' : ''}`
}

export function proseMatchLabel(hits: number): string {
  const n = Math.max(0, Math.round(Number(hits) || 0))
  if (n === 0) return 'مفيش موضع فيه الكلمات دي.'
  return `${count(n)} موضع فيه الكلمات دي.`
}

export function hadithBooksSummary(indexed: IndexedHadithBook): LibraryBook[] {
  const counts = new Map<number, number>()
  for (const entry of indexed.entries) {
    counts.set(entry.book, (counts.get(entry.book) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([book, count]) => ({ book, count, title: indexed.chapters[book] }))
    .sort((a, b) => (a.book === 0 ? 1 : b.book === 0 ? -1 : a.book - b.book))
}

export function searchHadithIndex(
  indexed: IndexedHadithBook,
  query: string,
  limit = 40
): { total: number; hits: LibraryHadith[] } {
  const words = foldForSearch(query).split(' ').filter(Boolean)
  if (words.length === 0) return { total: 0, hits: [] }
  const hits: LibraryHadith[] = []
  let total = 0
  for (const entry of indexed.entries) {
    if (!words.every((w) => entry.plain.includes(w))) continue
    total += 1
    if (hits.length < limit) {
      hits.push({ n: entry.n, book: entry.book, text: entry.text, chapterTitle: entry.chapterTitle })
    }
  }
  return { total, hits }
}

export interface RawTafsirFile {
  id?: string
  title?: string
  author?: string
  source?: string
  slug?: string
  licence?: string
  sourceUrl?: string
  suraCount?: number
  ayahCount?: number
  /** Optional deduplicated text pool (referenced by 0-based indices inside `suras`). */
  pool?: string[]
  suras?: Array<Array<string | number>>
}

function resolveTafsirCell(raw: RawTafsirFile, cell: string | number | undefined): string | null {
  if (typeof cell === 'string') return cell.trim() || null
  if (typeof cell === 'number' && cell >= 0 && Array.isArray(raw.pool)) {
    const text = raw.pool[cell]
    return typeof text === 'string' && text.trim().length > 0 ? text.trim() : null
  }
  return null
}

export function tafsirAyahFromFile(raw: RawTafsirFile | null, sura: number, aya: number): string | null {
  if (!raw || !Array.isArray(raw.suras)) return null
  const suraList = raw.suras[sura - 1]
  if (!Array.isArray(suraList)) return null
  return resolveTafsirCell(raw, suraList[aya - 1])
}

export function tafsirSuraFromFile(raw: RawTafsirFile | null, sura: number): string[] {
  if (!raw || !Array.isArray(raw.suras)) return []
  const suraList = raw.suras[sura - 1]
  if (!Array.isArray(suraList)) return []
  return suraList.map((cell) => resolveTafsirCell(raw, cell) ?? '')
}

export function searchTafsirFile(
  raw: RawTafsirFile | null,
  query: string,
  limit = 35
): { total: number; hits: TafsirSearchHit[] } {
  if (!raw || !Array.isArray(raw.suras)) return { total: 0, hits: [] }
  const words = foldForSearch(query).split(' ').filter(Boolean)
  if (words.length === 0) return { total: 0, hits: [] }

  // Fast path when pool is present: search unique commentary blocks once!
  if (Array.isArray(raw.pool)) {
    const matchingPool = new Set<number>()
    for (let i = 0; i < raw.pool.length; i++) {
      const folded = foldForSearch(raw.pool[i] ?? '')
      if (words.every((w) => folded.includes(w))) matchingPool.add(i)
    }
    if (matchingPool.size === 0) return { total: 0, hits: [] }
    const hits: TafsirSearchHit[] = []
    const seenBlocks = new Set<number>()
    let total = 0
    for (let s = 0; s < raw.suras.length; s++) {
      const ayahs = raw.suras[s]
      if (!Array.isArray(ayahs)) continue
      for (let a = 0; a < ayahs.length; a++) {
        const cell = ayahs[a]
        if (typeof cell !== 'number' || !matchingPool.has(cell) || seenBlocks.has(cell)) continue
        seenBlocks.add(cell)
        total += 1
        if (hits.length < limit) {
          hits.push({ sura: s + 1, aya: a + 1, text: raw.pool[cell] ?? '' })
        }
      }
    }
    return { total, hits }
  }

  const hits: TafsirSearchHit[] = []
  let total = 0
  for (let s = 0; s < raw.suras.length; s++) {
    const ayahs = raw.suras[s]
    if (!Array.isArray(ayahs)) continue
    for (let a = 0; a < ayahs.length; a++) {
      const text = resolveTafsirCell(raw, ayahs[a])
      if (!text) continue
      const folded = foldForSearch(text)
      if (!words.every((w) => folded.includes(w))) continue
      total += 1
      if (hits.length < limit) {
        hits.push({ sura: s + 1, aya: a + 1, text })
      }
    }
  }
  return { total, hits }
}

/**
 * Search inside a prose book.
 *
 * The text is unvocalised, and foldForSearch already folds hamza forms and ta
 * marbuta, so «ادم» finds «آدم» without any diacritics being present.
 */
export function searchProseChapters(
  chapters: Array<{ index: number; title: string; paragraphs: string[] }>,
  query: string,
  limit = 25
): { total: number; hits: Array<{ index: number; title: string; snippet: string }> } {
  const words = foldForSearch(query).split(' ').filter(Boolean)
  if (words.length === 0) return { total: 0, hits: [] }
  const hits: Array<{ index: number; title: string; snippet: string }> = []
  let total = 0
  for (const chapter of chapters) {
    for (const paragraph of chapter.paragraphs) {
      const folded = foldForSearch(paragraph)
      if (!words.every((word) => folded.includes(word))) continue
      total += 1
      if (hits.length < limit) {
        const at = Math.max(0, folded.indexOf(words[0]) - 60)
        hits.push({ index: chapter.index, title: chapter.title, snippet: paragraph.slice(at, at + 220) })
      }
      break
    }
  }
  return { total, hits }
}
