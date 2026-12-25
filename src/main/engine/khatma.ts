/**
 * File-backed + zlib code wrapper around src/shared/khatma.ts.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { QCF_PAGE_COUNT } from '../../shared/qcf4.js'
import { extractShareCodePayload } from '../../shared/share-code.js'
import {
  KHATMA_CODE_PREFIX,
  applyPartProgressData,
  createKhatmaData,
  deleteKhatmaData,
  normalizeKhatmaFile,
  parsePartCodePayload,
  progressOf,
  setPageReadData,
  splitPages,
  type Khatma,
  type KhatmaFile,
  type KhatmaPart,
  type PartCode,
  type PartProgress
} from '../../shared/khatma.js'

export { progressOf, splitPages, type Khatma, type KhatmaFile, type KhatmaPart, type PartCode, type PartProgress }

function read(file: string): KhatmaFile {
  try {
    return normalizeKhatmaFile(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch {
    return { version: 1, khatmas: [] }
  }
}

function write(file: string, data: KhatmaFile): KhatmaFile {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, file)
  return data
}

export function listKhatmas(file: string): Khatma[] {
  return read(file).khatmas
}

export function createKhatma(
  file: string,
  name: string,
  parts: number,
  names: string[],
  totalPages = QCF_PAGE_COUNT
): KhatmaFile {
  return write(file, createKhatmaData(read(file), name, parts, names, totalPages))
}

export function deleteKhatma(file: string, id: string): KhatmaFile {
  return write(file, deleteKhatmaData(read(file), id))
}

export function setPageRead(
  file: string,
  khatmaId: string,
  partId: string,
  page: number,
  isRead: boolean
): KhatmaFile {
  return write(file, setPageReadData(read(file), khatmaId, partId, page, isRead))
}

export function encodePart(khatma: Khatma, part: KhatmaPart): string {
  const payload = { k: khatma.name, n: part.name, f: part.fromPage, t: part.toPage, r: part.read }
  const packed = zlib.deflateRawSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 })
  return `${KHATMA_CODE_PREFIX}${packed.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
}

export function decodePart(code: string): PartCode | null {
  const raw = extractShareCodePayload(code)
  if (!raw) return null
  try {
    const buffer = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    const payload = JSON.parse(zlib.inflateRawSync(buffer).toString('utf8')) as {
      k?: string
      n?: string
      f?: number
      t?: number
      r?: number[]
    }
    return parsePartCodePayload(payload)
  } catch {
    return null
  }
}

export function applyPartProgress(file: string, khatmaId: string, code: PartCode): KhatmaFile {
  return write(file, applyPartProgressData(read(file), khatmaId, code))
}
