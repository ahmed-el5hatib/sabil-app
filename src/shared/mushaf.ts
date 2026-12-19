/**
 * Pure Mushaf queries and reciter ordering, shared between Desktop and Android.
 */
import { matchArabicName, normaliseArabic } from './arabic.js'
import { toArabicDigits } from './numerals.js'
import type { RecitationEdition } from './types.js'

export interface RawSura {
  n: number
  name: string
  tname?: string
  ayahs: number
  start: number
  type: string
}

export interface RawPage {
  n: number
  start: number
  end: number
}

export interface RawJuz {
  n: number
  start: number
}

export interface RawAyah {
  s: number
  a: number
  t: string
}

export interface QuranDataset {
  source: { text: string; meta: string; url: string }
  suras: RawSura[]
  pages: RawPage[]
  juzs: RawJuz[]
  ayahs: RawAyah[]
}

export interface MushafMeta {
  suras: Array<{ n: number; name: string; tname: string; ayahs: number; start: number; type: string }>
  juzs: RawJuz[]
  pageCount: number
  pages: Array<{ n: number; start: number }>
  source: { text: string; meta: string; url: string }
}

export interface MushafPageData {
  page: number
  juzNumber: number
  juzLabel: string
  ayahs: Array<{ number: number; sura: number; aya: number; text: string }>
  headers: Array<{ sura: number; name: string; firstAyah: number; ayahs: number; typeLabel: string }>
  lastPage: number
  bookmarks: number[]
}

const CANONICAL_BASMALA = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'
const LEADING_BASMALA_RE = /^بّ?ِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ\s+/

/**
 * Separates Tanzil's prepended Basmala from Ayah 1 at render time (without mutating
 * the verified source dataset) so every sura except Al-Fatiha (1) and At-Tawbah (9)
 * displays the Basmala centered on its own line below the sura banner.
 */
export function splitLeadingBasmala(
  sura: number,
  aya: number,
  text: string
): { basmala: string | null; text: string } {
  if (sura === 1 || sura === 9 || aya !== 1) {
    return { basmala: null, text }
  }
  const stripped = text.replace(LEADING_BASMALA_RE, '')
  if (stripped !== text && stripped.length > 0) {
    return { basmala: CANONICAL_BASMALA, text: stripped }
  }
  return { basmala: null, text }
}

export interface MushafSearchMatch {
  number: number
  sura: number
  aya: number
  text: string
  page: number
}

export function pageOfAyah(pages: Array<{ n: number; start: number }>, ayahIndex: number): number {
  let found = 1
  for (const entry of pages) {
    if (entry.start <= ayahIndex) found = entry.n
    else break
  }
  return found
}

export function buildMushafMeta(quran: QuranDataset): MushafMeta {
  return {
    suras: quran.suras.map((sura) => ({
      n: sura.n,
      name: sura.name,
      tname: sura.tname ?? '',
      ayahs: sura.ayahs,
      start: sura.start,
      type: sura.type
    })),
    juzs: quran.juzs,
    pageCount: quran.pages.length,
    pages: quran.pages.map((page) => ({ n: page.n, start: page.start })),
    source: quran.source
  }
}

export function buildSuraPages(quran: QuranDataset): Array<{ n: number; name: string; tname: string; page: number }> {
  return quran.suras.map((sura) => ({
    n: sura.n,
    name: sura.name,
    tname: sura.tname ?? '',
    page: pageOfAyah(quran.pages, sura.start)
  }))
}

export function buildMushafPage(
  quran: QuranDataset,
  pageNumber: number,
  state: { lastPage?: number; bookmarks?: number[] } = {}
): MushafPageData {
  const index = Math.max(0, Math.min(quran.pages.length - 1, Math.round(pageNumber) - 1))
  const page = quran.pages[index]
  const ayahs = quran.ayahs.slice(page.start, page.end + 1).map((item, offset) => ({
    number: page.start + offset,
    sura: item.s,
    aya: item.a,
    text: item.t
  }))
  const headers = quran.suras
    .map((sura, position) => ({ sura, position }))
    .filter(({ position }) => {
      const next = quran.suras[position + 1]
      const from = position === 0 ? 0 : quran.suras[position].start
      const to = next ? next.start : quran.ayahs.length
      return page.start < to && page.end >= from
    })
    .map(({ sura }) => ({
      sura: sura.n,
      name: sura.name,
      firstAyah: sura.start,
      ayahs: sura.ayahs,
      typeLabel: sura.type === 'Medinan' ? 'مدنية' : 'مكية'
    }))
  let juzNumber = 1
  for (const juz of quran.juzs) {
    if (juz.start <= page.start) juzNumber = juz.n
  }
  return {
    page: page.n,
    juzNumber,
    juzLabel: `الجزء ${toArabicDigits(juzNumber)}`,
    ayahs,
    headers,
    lastPage: state.lastPage ?? 1,
    bookmarks: state.bookmarks ?? []
  }
}

export function searchMushaf(quran: QuranDataset, query: string, limit = 60): MushafSearchMatch[] {
  const needle = normaliseArabic(query)
  if (needle.length < 2) return []
  const matches: MushafSearchMatch[] = []
  for (let index = 0; index < quran.ayahs.length && matches.length < limit; index++) {
    const item = quran.ayahs[index]
    const plain = normaliseArabic(item.t)
    const withDaggerAlef = item.t.includes('\u0670') ? normaliseArabic(item.t.replace(/\u0670/g, 'ا')) : ''
    if (!plain.includes(needle) && !withDaggerAlef.includes(needle)) continue
    const page = pageOfAyah(quran.pages, index)
    matches.push({ number: index, sura: item.s, aya: item.a, text: item.t, page })
  }
  return matches
}

/** The Egyptian Quran Radio generation, in canonical order. */
export const RADIO_GENERATION = [
  'محمود خليل الحصري',
  'مصطفى إسماعيل',
  'محمود علي البنا',
  'محمد رفعت',
  'محمد الطبلاوي',
  'عبدالباسط عبدالصمد',
  'محمد صديق المنشاوي'
]

export function sortReciters(reciters: RecitationEdition[], favourites: string[]): RecitationEdition[] {
  const rank = (entry: RecitationEdition): [number, number, string, string] => {
    const fav = favourites.includes(entry.id) ? 0 : 1
    const radio = RADIO_GENERATION.indexOf(entry.name)
    return [fav, radio === -1 ? 99 : radio, entry.rewaya, entry.name]
  }
  return [...reciters].sort((a, b) => {
    const [fa, ra, wa, na] = rank(a)
    const [fb, rb, wb, nb] = rank(b)
    if (fa !== fb) return fa - fb
    if (ra !== rb) return ra - rb
    const byRewaya = wa.localeCompare(wb, 'ar')
    return byRewaya !== 0 ? byRewaya : na.localeCompare(nb, 'ar')
  })
}

export function groupReciters(
  reciters: RecitationEdition[],
  favourites: string[],
  query = ''
): Array<{ title: string; items: RecitationEdition[] }> {
  const ordered = sortReciters(reciters, favourites)
  const visible = query.trim()
    ? ordered.filter(
        (entry) => matchArabicName(entry.name, query) || matchArabicName(entry.rewaya, query)
      )
    : ordered

  const favouritesGroup: RecitationEdition[] = []
  const radio: RecitationEdition[] = []
  const byRewaya = new Map<string, RecitationEdition[]>()
  for (const entry of visible) {
    if (favourites.includes(entry.id)) favouritesGroup.push(entry)
    else if (RADIO_GENERATION.includes(entry.name)) radio.push(entry)
    else {
      const key = entry.rewaya || 'روايات أخرى'
      if (!byRewaya.has(key)) byRewaya.set(key, [])
      byRewaya.get(key)!.push(entry)
    }
  }
  const out: Array<{ title: string; items: RecitationEdition[] }> = []
  if (favouritesGroup.length) out.push({ title: 'المفضّلون', items: favouritesGroup })
  if (radio.length) out.push({ title: 'الجيل الذهبي لإذاعة القرآن', items: radio })
  for (const [title, items] of [...byRewaya.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ar'))) {
    out.push({ title, items })
  }
  return out
}

/**
 * اسم ملف السورة عند المصدر: المختارات لها اسم من `tracks`، وبعض المصادر
 * بتسمّي سور معينة بدون تصفير (way2quran: 99.mp3 مش 099.mp3).
 */
export function surahFileName(reciter: RecitationEdition, sura: number): string {
  const track = reciter.tracks?.find((entry) => entry.sura === sura)
  if (track) return track.file
  const override = reciter.fileOverrides?.[String(sura)]
  if (override) return override
  return reciter.surahPattern === 'plain' ? String(sura) : String(sura).padStart(3, '0')
}

export function surahAudioUrl(reciter: RecitationEdition, sura: number): string {
  return `${reciter.surahBase ?? ''}${surahFileName(reciter, sura)}.mp3`
}
