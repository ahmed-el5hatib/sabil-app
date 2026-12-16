/**
 * Single-source channel list normalization shared between Desktop and Android.
 */
import type { Channel } from './types.js'

export interface SeedChannel {
  id?: string
  name: string
  url?: string
  channelId?: string | null
  verified?: boolean
  note?: string | null
  sourceName?: string | null
  kind?: 'lesson' | 'recitation'
  category?: string | null
  person?: string | null
  addedAt?: number
}

export function normalizeSeedChannels(entries: SeedChannel[]): Channel[] {
  return entries.map((entry, index) => ({
    id: entry.id ?? `seed-${index}`,
    name: entry.name,
    url: entry.url ?? '',
    channelId: entry.channelId ?? null,
    verified: entry.verified === true,
    userAdded: false,
    note: entry.note ?? (entry.verified === true ? null : 'لسه بيتحقق'),
    sourceName: entry.sourceName ?? null,
    kind: entry.kind ?? 'lesson',
    category: entry.category ?? null,
    person: entry.person ?? null,
    addedAt: entry.addedAt ?? 0
  }))
}

export function mergeChannels(seedEntries: SeedChannel[], userEntries: Channel[]): Channel[] {
  const seed = normalizeSeedChannels(seedEntries)
  const seedIds = new Set(seed.map((entry) => entry.id))
  const mine = (Array.isArray(userEntries) ? userEntries : [])
    .filter((channel) => channel && channel.id && !seedIds.has(channel.id))
    .map((channel) => ({
      ...channel,
      userAdded: true
    }))
  return [...seed, ...mine]
}

export interface ParsedChannelInput {
  kind: 'playlist' | 'channel' | 'rss'
  /** Canonical clean URL without tracking params (`si`, etc.). */
  url: string
  /** Stable unique ID (`pl:<id>`, `UC...`, `rss:<hash>`, or clean URL). */
  id: string
  channelId: string | null
  playlistId: string | null
  fallbackName: string
}

function stableShortHash(value: string): string {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) {
    h = Math.imul(h ^ value.charCodeAt(i), 16777619) >>> 0
  }
  return h.toString(36)
}

/**
 * Normalizes ANY YouTube channel/playlist link (including mobile share text,
 * `youtube.com/playlist?list=...&si=...`, `youtu.be/...?list=...`, `watch?v=...&list=...`,
 * `m.youtube.com`, `music.youtube.com`, bare handles `@...`, bare `PL...`/`UC...` IDs)
 * as well as official Podcast RSS URLs.
 */
export function parseChannelInput(rawInput: string): ParsedChannelInput {
  const trimmed = rawInput.trim()
  if (!trimmed) {
    throw new Error('اكتب رابط القناة أو قائمة التشغيل الأول.')
  }

  // Extract embedded URL when pasted from mobile share sheets ("شاهد قائمة... https://...")
  const embeddedUrl = /https?:\/\/[^\s"'<>]+/i.exec(trimmed)?.[0]
  let candidate = (embeddedUrl ?? trimmed).replace(/[),.;،]+$/, '').trim()

  // Bare handle / channel id / playlist id
  if (/^@[\w.-]{2,}$/.test(candidate)) {
    const clean = `https://www.youtube.com/${candidate}`
    return {
      kind: 'channel',
      url: `${clean}/videos`,
      id: clean,
      channelId: null,
      playlistId: null,
      fallbackName: candidate
    }
  }
  if (/^UC[\w-]{20,}$/.test(candidate)) {
    return {
      kind: 'channel',
      url: `https://www.youtube.com/channel/${candidate}/videos`,
      id: candidate,
      channelId: candidate,
      playlistId: null,
      fallbackName: candidate
    }
  }
  if (/^(?:PL|OLAK5uy_|UU|LL|FL)[\w-]{10,}$/.test(candidate)) {
    return {
      kind: 'playlist',
      url: `https://www.youtube.com/playlist?list=${candidate}`,
      id: `pl:${candidate}`,
      channelId: null,
      playlistId: candidate,
      fallbackName: `قائمة ${candidate.slice(0, 8)}`
    }
  }

  // Bare domain without scheme (e.g. "youtube.com/playlist?list=..." or "youtu.be/...")
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(candidate)) {
      candidate = `https://${candidate}`
    } else if (/^[\w.-]{2,30}$/.test(candidate)) {
      const clean = `https://www.youtube.com/@${candidate}`
      return {
        kind: 'channel',
        url: `${clean}/videos`,
        id: clean,
        channelId: null,
        playlistId: null,
        fallbackName: `@${candidate}`
      }
    } else {
      throw new Error('الرابط ده مش رابط قناة أو قائمة يوتيوب سليم.')
    }
  }

  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    throw new Error('الرابط ده مش سليم. انسخ الرابط كامل وجرّب تاني.')
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('الرابط ده مش رابط قناة أو قائمة يوتيوب سليم.')
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
  const isYouTube =
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be'

  // Direct podcast RSS link support
  if (!isYouTube) {
    const looksRss =
      /\.(rss|xml)(\?|$)/i.test(parsed.pathname) ||
      /\/(rss|feed)\b/i.test(parsed.pathname) ||
      host.startsWith('feeds.') ||
      host.includes('anchor.fm') ||
      host.includes('omnycontent.com') ||
      host.includes('buzzsprout.com') ||
      host.includes('simplecast.com') ||
      host.includes('spreaker.com') ||
      host.includes('rss.com')
    if (looksRss) {
      return {
        kind: 'rss',
        url: parsed.href,
        id: `rss:${stableShortHash(parsed.href)}`,
        channelId: null,
        playlistId: null,
        fallbackName: parsed.hostname
      }
    }
    throw new Error('الرابط ده مش رابط قناة أو قائمة يوتيوب سليم.')
  }

  // Any YouTube link containing a `list=` query param (playlist, watch?v=...&list=..., youtu.be/...?list=...)
  const listParam = parsed.searchParams.get('list')?.trim()
  if (listParam && /^[\w-]{10,}$/.test(listParam)) {
    return {
      kind: 'playlist',
      url: `https://www.youtube.com/playlist?list=${listParam}`,
      id: `pl:${listParam}`,
      channelId: null,
      playlistId: listParam,
      fallbackName: `قائمة ${listParam.slice(0, 8)}`
    }
  }

  // Standard YouTube channel paths: /channel/UC..., /@handle, /c/name, /user/name
  const cleanPath = parsed.pathname
    .replace(/\/+$/, '')
    .replace(/\/(videos|shorts|streams|featured|playlists|live|podcasts|about)$/i, '')

  const chMatch = /^\/channel\/(UC[\w-]{20,})$/i.exec(cleanPath)
  if (chMatch) {
    const cid = chMatch[1]
    return {
      kind: 'channel',
      url: `https://www.youtube.com/channel/${cid}/videos`,
      id: cid,
      channelId: cid,
      playlistId: null,
      fallbackName: cid
    }
  }

  const handleMatch = /^\/(@[^/]+)$/.exec(cleanPath)
  if (handleMatch) {
    const handle = decodeURIComponent(handleMatch[1])
    const base = `https://www.youtube.com/${handleMatch[1]}`
    return {
      kind: 'channel',
      url: `${base}/videos`,
      id: base,
      channelId: null,
      playlistId: null,
      fallbackName: handle
    }
  }

  const customMatch = /^\/(?:c|user)\/([^/]+)$/i.exec(cleanPath)
  if (customMatch) {
    const label = decodeURIComponent(customMatch[1])
    const base = `https://www.youtube.com${cleanPath}`
    return {
      kind: 'channel',
      url: `${base}/videos`,
      id: base,
      channelId: null,
      playlistId: null,
      fallbackName: label
    }
  }

  throw new Error('الرابط ده رابط فيديو واحد مش قناة أو قائمة تشغيل. انسخ رابط القناة أو رابط القائمة (playlist).')
}
