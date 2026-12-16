/**
 * Single-source official Podcast RSS parser (zero dependencies, shared by Desktop & Android).
 *
 * Extracts direct licensed audio enclosures (.mp3 / .m4a / .aac / .ogg) from standard
 * RSS 2.0 / iTunes podcast feeds so podcasts stream audio-only in the background
 * (screen off on Android) and download directly over HTTP without yt-dlp.
 */
import type { Lesson } from './types.js'

function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => {
      const code = Number.parseInt(h, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stableHash(input: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0
  }
  return `${h1.toString(36)}${h2.toString(36)}`
}

function parseItunesDuration(raw: string): number | null {
  const clean = raw
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  if (!clean) return null
  if (/^\d+$/.test(clean)) {
    const secs = Number(clean)
    return Number.isFinite(secs) && secs > 0 ? Math.round(secs) : null
  }
  const parts = clean.split(':').map((p) => Number(p))
  if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
    return Math.round(parts[0] * 60 + parts[1])
  }
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2])
  }
  return null
}

function extractEnclosureUrl(itemXml: string): string | null {
  const tagRegex = /<(?:enclosure|media:content)\b([^>]*?)\/?>/gi
  let match: RegExpExecArray | null
  let fallback: string | null = null
  while ((match = tagRegex.exec(itemXml)) !== null) {
    const attrs = match[1]
    const urlMatch = /\burl=["']([^"']+)["']/i.exec(attrs)
    if (!urlMatch) continue
    const url = decodeXml(urlMatch[1]).trim()
    if (!/^https?:\/\//i.test(url)) continue
    const typeMatch = /\btype=["']([^"']+)["']/i.exec(attrs)
    const mime = (typeMatch?.[1] ?? '').toLowerCase()
    if (mime.startsWith('audio/') || /\.(mp3|m4a|aac|ogg|opus)(\?|$)/i.test(url)) {
      return url
    }
    if (!fallback) fallback = url
  }
  return fallback
}

export function parsePodcastRss(xml: string, limit = 120): Lesson[] {
  const out: Lesson[] = []
  const seen = new Set<string>()
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi
  let match: RegExpExecArray | null
  while ((match = itemRegex.exec(xml)) !== null && out.length < limit) {
    const block = match[1]
    const audioUrl = extractEnclosureUrl(block)
    if (!audioUrl) continue
    const titleRaw = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? ''
    const title = decodeXml(titleRaw)
    if (!title) continue
    const guidRaw = /<guid\b[^>]*>([\s\S]*?)<\/guid>/i.exec(block)?.[1] ?? ''
    const guid = decodeXml(guidRaw) || audioUrl
    const id = `rss:${stableHash(guid)}`
    if (seen.has(id)) continue
    seen.add(id)
    const durRaw = /<itunes:duration\b[^>]*>([\s\S]*?)<\/itunes:duration>/i.exec(block)?.[1] ?? ''
    const durationSeconds = parseItunesDuration(decodeXml(durRaw))
    out.push({
      videoId: id,
      title,
      durationSeconds,
      url: audioUrl,
      audioUrl
    })
  }
  return out
}

export function extractRssFeedTitle(xml: string): string | null {
  const channelHeader = xml.split(/<item\b/i)[0] ?? xml
  const match = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(channelHeader)
  if (!match) return null
  const title = decodeXml(match[1])
  return title || null
}
