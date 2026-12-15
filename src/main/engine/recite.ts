/**
 * Recitation, from mp3quran.net (licensed source).
 *
 * Uses pathToFileURL so local offline files play reliably on Windows, macOS,
 * and Linux regardless of spaces or Arabic characters in the path.
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { bi } from '../../shared/i18n-error.js'

export interface ReciterEntry {
  id: string
  name: string
  rewaya: string
  style: string
  ayahBase: string | null
  surahBase: string | null
  suras: number
}

export interface RecitePlan {
  kind: 'ayah' | 'surah'
  /** Absolute file:/// URLs (properly encoded) or https:// CDN URLs, in order. */
  files: string[]
  local: boolean
  /** Where the files live once downloaded. */
  dir: string
}

const pad = (value: number, size: number): string => String(value).padStart(size, '0')

export function audioDir(root: string, editionId: string, sura: number): string {
  const safe = editionId.replace(/[^\w-]/g, '_')
  return path.join(root, 'audio', safe, pad(sura, 3))
}

function ayahNames(sura: number, ayahCount: number): string[] {
  return Array.from({ length: ayahCount }, (_, index) => `${pad(sura, 3)}${pad(index + 1, 3)}.mp3`)
}

function fileExistsWithBytes(file: string): boolean {
  try {
    return fs.existsSync(file) && fs.statSync(file).size > 0
  } catch {
    return false
  }
}

/** What a sura would be played from, preferring files already on the disk. */
export function planFor(
  reciter: ReciterEntry,
  sura: number,
  ayahCount: number,
  root: string
): RecitePlan {
  const dir = audioDir(root, reciter.id, sura)

  if (reciter.ayahBase && ayahCount > 0) {
    const names = ayahNames(sura, ayahCount)
    const local = names.map((name) => path.join(dir, name))
    if (local.every(fileExistsWithBytes)) {
      return { kind: 'ayah', files: local.map((file) => pathToFileURL(file).href), local: true, dir }
    }
    return { kind: 'ayah', files: names.map((name) => `${reciter.ayahBase}${name}`), local: false, dir }
  }

  if (!reciter.surahBase) throw new Error(bi('القارئ ده مش متاح للتلاوة.', 'reciter has no audio source'))
  const name = `${pad(sura, 3)}.mp3`
  const local = path.join(dir, name)
  if (fileExistsWithBytes(local)) {
    return { kind: 'surah', files: [pathToFileURL(local).href], local: true, dir }
  }
  return { kind: 'surah', files: [`${reciter.surahBase}${name}`], local: false, dir }
}

async function fetchTo(url: string, file: string): Promise<void> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.byteLength === 0) throw new Error(bi('الملف رجع فاضي.', 'empty audio file'))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.part`
  fs.writeFileSync(tmp, buffer)
  fs.renameSync(tmp, file)
}

/** Download a whole sura for offline listening, resuming any already-saved ayahs. */
export async function downloadSura(
  reciter: ReciterEntry,
  sura: number,
  ayahCount: number,
  root: string,
  onProgress?: (done: number, total: number) => void
): Promise<{ dir: string; files: number; kind: 'ayah' | 'surah' }> {
  const dir = audioDir(root, reciter.id, sura)

  if (reciter.ayahBase && ayahCount > 0) {
    const names = ayahNames(sura, ayahCount)
    let done = 0
    for (const name of names) {
      const file = path.join(dir, name)
      if (!fileExistsWithBytes(file)) {
        await fetchTo(`${reciter.ayahBase}${name}`, file)
      }
      done += 1
      onProgress?.(done, names.length)
    }
    return { dir, files: names.length, kind: 'ayah' }
  }

  if (!reciter.surahBase) throw new Error(bi('القارئ ده مش متاح للتلاوة.', 'reciter has no audio source'))
  const name = `${pad(sura, 3)}.mp3`
  const file = path.join(dir, name)
  if (!fileExistsWithBytes(file)) {
    await fetchTo(`${reciter.surahBase}${name}`, file)
  }
  onProgress?.(1, 1)
  return { dir, files: 1, kind: 'surah' }
}
