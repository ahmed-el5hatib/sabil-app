import * as fs from 'node:fs'
import { foldForSearch } from '../../shared/arabic.js'

/**
 * المكتبة: the shipped hadith text, read straight from the file we bundle.
 *
 * Nothing here writes or rewrites a hadith. The Arabic body, the hadith number
 * and the book number are exactly what the source file carries; this module
 * only folds the text for search and hands rows back.
 *
 * Section names in the source are English, so no Arabic chapter name is shown:
 * a book appears by its number («كتاب ١») until a verified Arabic list exists.
 */
export interface LibraryHadith {
  n: number
  book: number
  text: string
}

export interface LibraryInfo {
  source: string
  edition: string
  licence: string
  sourceUrl: string
  count: number
  sections: number
}

export interface LibraryBook {
  book: number
  count: number
}

interface RawFile {
  source?: string
  edition?: string
  licence?: string
  sourceUrl?: string
  sectionCount?: number
  hadiths?: Array<{ n?: number; book?: number; text?: string }>
}

interface Entry extends LibraryHadith {
  plain: string
}

interface Loaded {
  path: string
  entries: Entry[]
  info: LibraryInfo
}

let cached: Loaded | null = null

function load(file: string): Loaded | null {
  if (cached && cached.path === file) return cached
  let raw: RawFile
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8')) as RawFile
  } catch {
    return null
  }
  const entries: Entry[] = (raw.hadiths ?? []).map((item) => {
    const text = String(item.text ?? '').trim()
    return { n: Number(item.n ?? 0), book: Number(item.book ?? 0), text, plain: foldForSearch(text) }
  })
  const info: LibraryInfo = {
    source: raw.source ?? '',
    edition: raw.edition ?? '',
    licence: raw.licence ?? '',
    sourceUrl: raw.sourceUrl ?? '',
    count: entries.length,
    sections: raw.sectionCount ?? 0
  }
  cached = { path: file, entries, info }
  return cached
}

export function libraryInfo(file: string): LibraryInfo | null {
  return load(file)?.info ?? null
}

export function libraryBooks(file: string): LibraryBook[] {
  const loaded = load(file)
  if (!loaded) return []
  const counts = new Map<number, number>()
  for (const entry of loaded.entries) counts.set(entry.book, (counts.get(entry.book) ?? 0) + 1)
  return [...counts.entries()]
    .map(([book, count]) => ({ book, count }))
    // Book 0 is the source's rows with no book reference; they are real hadiths
    // and stay searchable, so they are listed last instead of dropped.
    .sort((a, b) => (a.book === 0 ? 1 : b.book === 0 ? -1 : a.book - b.book))
}

/** Every word in the query must appear in the hadith, in any order. */
export function librarySearch(
  file: string,
  query: string,
  limit = 40
): { total: number; hits: LibraryHadith[]; missing?: boolean } {
  const loaded = load(file)
  if (!loaded) return { total: 0, hits: [], missing: true }
  const words = foldForSearch(query).split(' ').filter(Boolean)
  if (words.length === 0) return { total: 0, hits: [] }
  const hits: LibraryHadith[] = []
  let total = 0
  for (const entry of loaded.entries) {
    if (!words.every((word) => entry.plain.includes(word))) continue
    total += 1
    if (hits.length < limit) hits.push({ n: entry.n, book: entry.book, text: entry.text })
  }
  return { total, hits }
}

export function libraryHadith(file: string, n: number): LibraryHadith | null {
  const loaded = load(file)
  const found = loaded?.entries.find((entry) => entry.n === n)
  return found ? { n: found.n, book: found.book, text: found.text } : null
}

export function libraryBook(file: string, book: number, limit = 60): LibraryHadith[] {
  const loaded = load(file)
  if (!loaded) return []
  return loaded.entries
    .filter((entry) => entry.book === book)
    .slice(0, limit)
    .map((entry) => ({ n: entry.n, book: entry.book, text: entry.text }))
}
