/**
 * Pure Khatma domain logic, shared between Desktop and Android.
 * Persistence and compression (deflate-raw) live in the platform adapters.
 */
import { toArabicDigits } from './numerals.js'
import { QCF_PAGE_COUNT } from './qcf4.js'

export interface KhatmaPart {
  id: string
  name: string
  fromPage: number
  toPage: number
  read: number[]
}

export interface Khatma {
  id: string
  name: string
  createdAt: number
  totalPages: number
  parts: KhatmaPart[]
}

export interface KhatmaFile {
  version: 1
  khatmas: Khatma[]
}

export interface PartProgress {
  read: number
  total: number
}

export interface PartCode {
  khatma: string
  name: string
  fromPage: number
  toPage: number
  read: number[]
}

export const KHATMA_CODE_PREFIX = 'سبيل-ختمة:'

const ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر']

export function defaultPartName(index: number): string {
  return `الجزء ${ORDINALS[index] ?? toArabicDigits(index + 1)}`
}

/** Split the pages evenly, giving the remainder to the first parts one by one. */
export function splitPages(totalPages: number, parts: number): Array<{ fromPage: number; toPage: number }> {
  const count = Math.max(1, Math.min(60, Math.round(parts)))
  const pages = Math.max(1, Math.round(totalPages))
  const base = Math.floor(pages / count)
  const remainder = pages % count
  const out: Array<{ fromPage: number; toPage: number }> = []
  let cursor = 1
  for (let index = 0; index < count; index += 1) {
    const size = base + (index < remainder ? 1 : 0)
    out.push({ fromPage: cursor, toPage: cursor + size - 1 })
    cursor += size
  }
  return out
}

/**
 * حالة الختمة اللي العرض بيعرضها: كام صفحة اتقرأت، ونسبة الإنجاز، وهل خلصت.
 *
 * لما آخر صفحة تتعلّم مفيش أي حاجة كانت بتقول للمستخدم إن الختمة تمّت — الشريط
 * بيوصل ١٠٠٪ وبس. الفانكشن دي بتخلي الحالة واضحة وقابلة للاختبار.
 */
export function khatmaProgress(
  khatma: Pick<Khatma, 'totalPages' | 'parts'>
): { read: number; total: number; percent: number; complete: boolean } {
  const total = Math.max(0, Math.round(Number(khatma.totalPages) || 0))
  const read = khatma.parts.reduce((sum, part) => sum + (Array.isArray(part.read) ? part.read.length : 0), 0)
  const percent = total > 0 ? Math.min(100, Math.round((read / total) * 100)) : 0
  return { read, total, percent, complete: total > 0 && read >= total }
}

export function makeId(prefix = 'k'): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function normalizeKhatmaFile(raw: unknown): KhatmaFile {
  const parsed = raw as Partial<KhatmaFile> | null
  if (!parsed || !Array.isArray(parsed.khatmas)) return { version: 1, khatmas: [] }
  return {
    version: 1,
    khatmas: parsed.khatmas.filter((entry) => entry && typeof entry.id === 'string')
  }
}

export function createKhatmaData(
  data: KhatmaFile,
  name: string,
  parts: number,
  names: string[],
  totalPages = QCF_PAGE_COUNT
): KhatmaFile {
  const ranges = splitPages(totalPages, parts)
  const khatma: Khatma = {
    id: makeId('k'),
    name: name.trim() || 'ختمة',
    createdAt: Date.now(),
    totalPages,
    parts: ranges.map((range, index) => ({
      id: makeId('p'),
      name: (names[index] ?? '').trim() || defaultPartName(index),
      fromPage: range.fromPage,
      toPage: range.toPage,
      read: []
    }))
  }
  return { version: 1, khatmas: [khatma, ...data.khatmas] }
}

export function deleteKhatmaData(data: KhatmaFile, id: string): KhatmaFile {
  return { version: 1, khatmas: data.khatmas.filter((entry) => entry.id !== id) }
}

export function setPageReadData(
  data: KhatmaFile,
  khatmaId: string,
  partId: string,
  page: number,
  isRead: boolean
): KhatmaFile {
  return {
    version: 1,
    khatmas: data.khatmas.map((entry) => {
      if (entry.id !== khatmaId) return entry
      return {
        ...entry,
        parts: entry.parts.map((part) => {
          if (part.id !== partId || page < part.fromPage || page > part.toPage) return part
          const has = part.read.includes(page)
          let next = part.read
          if (isRead && !has) next = [...part.read, page].sort((a, b) => a - b)
          else if (!isRead && has) next = part.read.filter((p) => p !== page)
          return { ...part, read: next }
        })
      }
    })
  }
}

export function progressOf(part: KhatmaPart): PartProgress {
  return { read: part.read.length, total: part.toPage - part.fromPage + 1 }
}

export function applyPartProgressData(data: KhatmaFile, khatmaId: string, code: PartCode): KhatmaFile {
  return {
    version: 1,
    khatmas: data.khatmas.map((entry) => {
      if (entry.id !== khatmaId) return entry
      return {
        ...entry,
        parts: entry.parts.map((part) => {
          if (part.fromPage !== code.fromPage || part.toPage !== code.toPage) return part
          return {
            ...part,
            read: [...new Set([...part.read, ...code.read])].sort((a, b) => a - b)
          }
        })
      }
    })
  }
}

export function parsePartCodePayload(payload: {
  k?: string
  n?: string
  f?: number
  t?: number
  r?: number[]
}): PartCode | null {
  const fromPage = Math.round(Number(payload.f))
  const toPage = Math.round(Number(payload.t))
  if (!Number.isFinite(fromPage) || !Number.isFinite(toPage) || toPage < fromPage) return null
  return {
    khatma: String(payload.k ?? ''),
    name: String(payload.n ?? ''),
    fromPage,
    toPage,
    read: Array.isArray(payload.r)
      ? payload.r.map((value) => Math.round(Number(value))).filter((page) => page >= fromPage && page <= toPage)
      : []
  }
}
