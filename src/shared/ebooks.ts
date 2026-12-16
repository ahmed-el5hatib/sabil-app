/**
 * Pure zero-dependency personal eBook parser («كتبي» — Desktop + Android).
 *
 * Supports:
 *   - `.txt` / `.md`: clean RTL paragraph pagination
 *   - `.epub`: native ZIP (STORED + DEFLATE via DecompressionStream) + OPF spine + XHTML extraction
 *   - `.pdf`: metadata & binary pass-through for native viewer
 */

export interface MyBookPage {
  chapter?: string
  text: string
}

export interface MyBookChapter {
  title: string
  page: number
}

export interface MyBookMeta {
  id: string
  title: string
  author: string
  format: 'epub' | 'txt' | 'pdf'
  fileName: string
  sizeBytes: number
  pageCount: number
  lastPage: number
  bookmarks: number[]
  addedAt: number
}

export interface MyBookParsed {
  title: string
  author: string
  pages: MyBookPage[]
  chapters: MyBookChapter[]
}

const MAX_CHARS_PER_PAGE = 1650

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
}

export function stripHtmlToText(html: string): { heading: string; text: string } {
  const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html)
  const core = bodyMatch ? bodyMatch[1] : html
  const clean = core
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')

  const headingMatch = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(clean)
  const heading = headingMatch
    ? decodeHtmlEntities(headingMatch[1].replace(/<[^>]+>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim()
    : ''

  const withBreaks = clean
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote|tr|section|article)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')

  const text = decodeHtmlEntities(withBreaks)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return { heading, text }
}

export function paginateParagraphs(rawText: string, chapter?: string, maxChars = MAX_CHARS_PER_PAGE): MyBookPage[] {
  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
  if (!normalized) return []
  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  const pages: MyBookPage[] = []
  let buffer = ''

  const flush = (): void => {
    const trimmed = buffer.trim()
    if (trimmed) pages.push(chapter ? { chapter, text: trimmed } : { text: trimmed })
    buffer = ''
  }

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      flush()
      // Split long paragraph on sentence/word boundaries
      let rest = para
      while (rest.length > maxChars) {
        let cut = rest.lastIndexOf('\n', maxChars)
        if (cut < maxChars * 0.5) cut = rest.lastIndexOf(' ', maxChars)
        if (cut < maxChars * 0.4) cut = maxChars
        pages.push(chapter ? { chapter, text: rest.slice(0, cut).trim() } : { text: rest.slice(0, cut).trim() })
        rest = rest.slice(cut).trim()
      }
      if (rest) buffer = rest
      continue
    }
    if (buffer.length > 0 && buffer.length + para.length + 2 > maxChars) {
      flush()
    }
    buffer = buffer ? `${buffer}\n\n${para}` : para
  }
  flush()
  return pages
}

export function parsePlainTextBook(rawText: string, fallbackTitle: string): MyBookParsed {
  const cleanTitle = fallbackTitle.replace(/\.(?:txt|md)$/i, '').trim() || 'كتاب'
  const pages = paginateParagraphs(rawText)
  return {
    title: cleanTitle,
    author: 'كتاب محلي',
    pages: pages.length > 0 ? pages : [{ text: rawText.trim() || 'الملف فارغ.' }],
    chapters: [{ title: cleanTitle, page: 1 }]
  }
}

/* ----------------------------------------------------- pure ZIP / EPUB parser */

interface ZipEntry {
  name: string
  method: number
  compressedSize: number
  uncompressedSize: number
  localHeaderOffset: number
}

function readU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8)
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0
}

function listZipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  // Find End of Central Directory signature 0x06054b50 from the tail
  const minPos = Math.max(0, bytes.length - 65557)
  let eocd = -1
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('ملف EPUB غير صالح أو تالف.')

  const entryCount = readU16(bytes, eocd + 10)
  const cdOffset = readU32(bytes, eocd + 16)
  const dec = new TextDecoder('utf-8')
  const map = new Map<string, ZipEntry>()

  let ptr = cdOffset
  for (let i = 0; i < entryCount && ptr + 46 <= bytes.length; i++) {
    if (readU32(bytes, ptr) !== 0x02014b50) break
    const method = readU16(bytes, ptr + 10)
    const compressedSize = readU32(bytes, ptr + 20)
    const uncompressedSize = readU32(bytes, ptr + 24)
    const nameLen = readU16(bytes, ptr + 28)
    const extraLen = readU16(bytes, ptr + 30)
    const commentLen = readU16(bytes, ptr + 32)
    const localHeaderOffset = readU32(bytes, ptr + 42)
    const name = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen))
    map.set(name, { name, method, compressedSize, uncompressedSize, localHeaderOffset })
    ptr += 46 + nameLen + extraLen + commentLen
  }
  return map
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const copy = new Uint8Array(compressed.byteLength)
    copy.set(compressed)
    const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    const buf = await new Response(stream).arrayBuffer()
    return new Uint8Array(buf)
  }
  throw new Error('فك ضغط EPUB غير مدعوم على هذا الجهاز.')
}

async function readZipEntryText(bytes: Uint8Array, entries: Map<string, ZipEntry>, targetPath: string): Promise<string | null> {
  const normalized = targetPath.replace(/^\/+/, '')
  const entry =
    entries.get(normalized) ??
    entries.get(decodeURIComponent(normalized)) ??
    [...entries.values()].find((e) => e.name.toLowerCase() === normalized.toLowerCase())
  if (!entry) return null

  const off = entry.localHeaderOffset
  if (off + 30 > bytes.length || readU32(bytes, off) !== 0x04034b50) return null
  const nameLen = readU16(bytes, off + 26)
  const extraLen = readU16(bytes, off + 28)
  const dataStart = off + 30 + nameLen + extraLen
  const slice = bytes.subarray(dataStart, dataStart + entry.compressedSize)

  let out: Uint8Array
  if (entry.method === 0) out = slice
  else if (entry.method === 8) out = await inflateRaw(slice)
  else return null

  return new TextDecoder('utf-8').decode(out)
}

function resolveRelativePath(baseDir: string, href: string): string {
  const cleanHref = href.split('#')[0].split('?')[0]
  if (!baseDir) return cleanHref.replace(/^\/+/, '')
  const parts = `${baseDir}/${cleanHref}`.split('/')
  const stack: string[] = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') stack.pop()
    else stack.push(part)
  }
  return stack.join('/')
}

export async function parseEpubBytes(bytes: Uint8Array, fallbackTitle: string): Promise<MyBookParsed> {
  const entries = listZipEntries(bytes)
  const containerXml = await readZipEntryText(bytes, entries, 'META-INF/container.xml')
  let opfPath = containerXml ? /full-path=["']([^"']+)["']/i.exec(containerXml)?.[1] ?? '' : ''
  if (!opfPath) {
    opfPath = [...entries.keys()].find((k) => /\.opf$/i.test(k)) ?? ''
  }

  let title = fallbackTitle.replace(/\.epub$/i, '').trim() || 'كتاب'
  let author = 'كتاب محلي'
  const spineFiles: string[] = []

  if (opfPath) {
    const opfXml = await readZipEntryText(bytes, entries, opfPath)
    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : ''
    if (opfXml) {
      const tMatch = /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opfXml)
      if (tMatch?.[1]?.trim()) title = decodeHtmlEntities(tMatch[1].replace(/<[^>]+>/g, '').trim())
      const aMatch = /<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i.exec(opfXml)
      if (aMatch?.[1]?.trim()) author = decodeHtmlEntities(aMatch[1].replace(/<[^>]+>/g, '').trim())

      const manifest = new Map<string, string>()
      for (const itemMatch of opfXml.matchAll(/<item\b([^>]+)>/gi)) {
        const attrs = itemMatch[1]
        const id = /\bid=["']([^"']+)["']/i.exec(attrs)?.[1]
        const href = /\bhref=["']([^"']+)["']/i.exec(attrs)?.[1]
        if (id && href) manifest.set(id, resolveRelativePath(opfDir, href))
      }

      for (const refMatch of opfXml.matchAll(/<itemref\b([^>]+)>/gi)) {
        const idref = /\bidref=["']([^"']+)["']/i.exec(refMatch[1])?.[1]
        const resolved = idref ? manifest.get(idref) : null
        if (resolved) spineFiles.push(resolved)
      }
    }
  }

  if (spineFiles.length === 0) {
    const fallbackHtml = [...entries.keys()]
      .filter((k) => /\.(?:x?html?|htm)$/i.test(k) && !/nav|toc/i.test(k))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    spineFiles.push(...fallbackHtml)
  }

  const pages: MyBookPage[] = []
  const chapters: MyBookChapter[] = []

  for (const file of spineFiles) {
    const html = await readZipEntryText(bytes, entries, file)
    if (!html) continue
    const { heading, text } = stripHtmlToText(html)
    if (text.length < 15) continue
    const chapterLabel = heading || undefined
    const startPage = pages.length + 1
    const chunked = paginateParagraphs(text, chapterLabel)
    if (chunked.length > 0) {
      if (chapterLabel && (chapters.length === 0 || chapters[chapters.length - 1].title !== chapterLabel)) {
        chapters.push({ title: chapterLabel, page: startPage })
      }
      pages.push(...chunked)
    }
  }

  if (pages.length === 0) {
    throw new Error('ملف EPUB ده مفيهوش نص عربي مقروء (ممكن يكون صور بس).')
  }

  return { title, author, pages, chapters }
}
