import * as fs from 'node:fs'
import * as path from 'node:path'
import {
  hadithBooksSummary,
  indexHadithFile,
  searchHadithIndex,
  searchTafsirFile,
  TAFSIR_BOOKS,
  tafsirAyahFromFile,
  tafsirSuraFromFile,
  type IndexedHadithBook,
  type RawHadithFile,
  type RawTafsirFile
} from '../../shared/library-core.js'
import type {
  HadithBookId,
  LibraryBook,
  LibraryHadith,
  LibraryInfo,
  LibrarySearchResult,
  TafsirAyahResult,
  TafsirBookId,
  TafsirSearchResult
} from '../../shared/types.js'

const hadithCache = new Map<string, IndexedHadithBook>()
const tafsirCache = new Map<string, RawTafsirFile>()

function resolveBookFile(dirOrFile: string, fileName: string): string {
  // Backward compatibility if a caller passes a direct .json path (e.g. bukhari.json)
  if (dirOrFile.endsWith('.json')) {
    return fileName === 'bukhari.json' ? dirOrFile : path.join(path.dirname(dirOrFile), fileName)
  }
  return path.join(dirOrFile, fileName)
}

function loadHadith(dirOrFile: string, bookId: HadithBookId = 'bukhari'): IndexedHadithBook | null {
  const file = resolveBookFile(dirOrFile, `${bookId}.json`)
  const cached = hadithCache.get(file)
  if (cached) return cached
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as RawHadithFile
    const indexed = indexHadithFile(bookId, raw)
    hadithCache.set(file, indexed)
    return indexed
  } catch {
    return null
  }
}

function loadTafsir(dirOrFile: string, bookId: TafsirBookId): RawTafsirFile | null {
  const file = resolveBookFile(dirOrFile, `${bookId}.json`)
  const cached = tafsirCache.get(file)
  if (cached) return cached
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as RawTafsirFile
    tafsirCache.set(file, raw)
    return raw
  } catch {
    return null
  }
}

export function libraryInfo(dirOrFile: string, bookId: HadithBookId = 'bukhari'): LibraryInfo | null {
  return loadHadith(dirOrFile, bookId)?.info ?? null
}

export function libraryBooks(dirOrFile: string, bookId: HadithBookId = 'bukhari'): LibraryBook[] {
  const indexed = loadHadith(dirOrFile, bookId)
  return indexed ? hadithBooksSummary(indexed) : []
}

export function librarySearch(
  dirOrFile: string,
  query: string,
  bookId: HadithBookId = 'bukhari',
  limit = 40
): LibrarySearchResult {
  const indexed = loadHadith(dirOrFile, bookId)
  if (!indexed) return { total: 0, hits: [], missing: true }
  return searchHadithIndex(indexed, query, limit)
}

export function libraryHadith(dirOrFile: string, n: number, bookId: HadithBookId = 'bukhari'): LibraryHadith | null {
  const indexed = loadHadith(dirOrFile, bookId)
  const found = indexed?.entries.find((entry) => entry.n === n)
  return found ? { n: found.n, book: found.book, text: found.text, chapterTitle: found.chapterTitle } : null
}

export function libraryBook(dirOrFile: string, book: number, bookId: HadithBookId = 'bukhari'): LibraryHadith[] {
  const indexed = loadHadith(dirOrFile, bookId)
  if (!indexed) return []
  return indexed.entries
    .filter((entry) => entry.book === book)
    .map((entry) => ({ n: entry.n, book: entry.book, text: entry.text, chapterTitle: entry.chapterTitle }))
}

export function tafsirAyah(dirOrFile: string, bookId: TafsirBookId, sura: number, aya: number): TafsirAyahResult {
  const meta = TAFSIR_BOOKS.find((b) => b.id === bookId) ?? TAFSIR_BOOKS[0]
  const raw = loadTafsir(dirOrFile, bookId)
  if (!raw) {
    return { bookId, title: meta.title, author: meta.author, text: null, missing: true }
  }
  return {
    bookId,
    title: raw.title ?? meta.title,
    author: raw.author ?? meta.author,
    text: tafsirAyahFromFile(raw, sura, aya)
  }
}

export function tafsirSura(dirOrFile: string, bookId: TafsirBookId, sura: number): { ayahs: string[]; missing?: boolean } {
  const raw = loadTafsir(dirOrFile, bookId)
  if (!raw) return { ayahs: [], missing: true }
  return { ayahs: tafsirSuraFromFile(raw, sura) }
}

export function tafsirSearch(
  dirOrFile: string,
  bookId: TafsirBookId,
  query: string,
  limit = 35
): TafsirSearchResult {
  const raw = loadTafsir(dirOrFile, bookId)
  if (!raw) return { total: 0, hits: [], missing: true }
  return searchTafsirFile(raw, query, limit)
}
