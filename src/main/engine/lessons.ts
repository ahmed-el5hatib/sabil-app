/**
 * Channel & series lesson listing.
 *
 * Supports paged unlimited channel/playlist reads (LESSONS_PAGE_SIZE = 100) via
 * yt-dlp when installed, and direct public YouTube HTML (legacy renderers +
 * modern lockupViewModel) / Atom RSS fallback so browsing channels and series
 * always works out of the box even without yt-dlp.
 */
import type { Channel, Lesson } from '../../shared/types.js'
import { parseChannelInput } from '../../shared/channels.js'
import { isYouTubeUrl } from '../../shared/directory.js'
import { bi } from '../../shared/i18n-error.js'
import { extractRssFeedTitle, parsePodcastRss } from '../../shared/rss.js'
import { excludedLesson } from './lesson-filter.js'
import { listPlaylistInfo, type YtDlpTool } from './ytdlp.js'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

/** A channel whose lessons come from one playlist he chose, not from a channel tab. */
export function isPlaylistSource(channel: Channel): boolean {
  return /[?&]list=/.test(channel.url)
}

export function channelFeedUrl(channel: Channel, shorts = false): string {
  // A playlist is read as it is: appending /videos to it would 404.
  if (isPlaylistSource(channel)) return channel.url
  const tab = shorts ? 'shorts' : 'videos'
  if (channel.channelId) return `https://www.youtube.com/channel/${channel.channelId}/${tab}`
  const base = channel.url.replace(/\/+$/, '').replace(/\/(videos|shorts|streams|featured)$/, '')
  return `${base}/${tab}`
}

export interface LessonsOptions {
  tool: YtDlpTool | null
  cookiesFromBrowser?: string | null
  /** First item to read, 1-based. */
  start?: number
  /** How many items this page holds. */
  count?: number
  /** Legacy alias for count. */
  limit?: number
  includeShorts?: boolean
}

/** How much of a list is read at a time. Nothing is capped: the list is paged. */
export const LESSONS_PAGE_SIZE = 100

export interface LessonsPage {
  lessons: Lesson[]
  /** How many items the source reports, when it says. */
  total: number | null
  hasMore: boolean
  /** Items the source lists but cannot serve any more (deleted uploads / excluded clips). */
  hidden: number
}

/** Bumped when the way lessons are listed changes, so old caches are ignored. */
export const LESSONS_CACHE_VERSION = 6

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
}

function parseAtomFeed(xml: string, limit: number): Lesson[] {
  const out: Lesson[] = []
  const seen = new Set<string>()
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g
  let match: RegExpExecArray | null
  while ((match = entryRegex.exec(xml)) !== null && out.length < limit) {
    const block = match[1]
    const idMatch = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(block)
    const titleMatch = /<title>([\s\S]*?)<\/title>/.exec(block)
    const videoId = idMatch?.[1]?.trim()
    if (!videoId || seen.has(videoId)) continue
    seen.add(videoId)
    out.push({
      videoId,
      title: decodeXmlEntities(titleMatch?.[1]?.trim() || videoId),
      durationSeconds: null,
      url: `https://www.youtube.com/watch?v=${videoId}`
    })
  }
  return out
}

function parseDurationText(label: string): number | null {
  const clean = label.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  const parts = clean.split(':').map((n) => Number(n))
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n))) return null
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  return parts[0] * 3600 + parts[1] * 60 + parts[2]
}

function lockupDurationText(vm: Record<string, unknown>): string {
  const contentImage = vm.contentImage as { thumbnailViewModel?: { overlays?: Array<Record<string, unknown>> } } | undefined
  const overlays = contentImage?.thumbnailViewModel?.overlays
  if (!Array.isArray(overlays)) return ''
  for (const ov of overlays) {
    const bottom = ov?.thumbnailBottomOverlayViewModel as { badges?: Array<{ thumbnailBadgeViewModel?: { text?: string } }> } | undefined
    const text = bottom?.badges?.[0]?.thumbnailBadgeViewModel?.text
    if (typeof text === 'string' && text.trim()) return text
  }
  return ''
}

function extractYtInitialData(html: string): unknown | null {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = ', 'ytInitialData = ']
  for (const marker of markers) {
    const at = html.indexOf(marker)
    if (at === -1) continue
    const start = html.indexOf('{', at)
    if (start === -1) continue
    let depth = 0
    let inString = false
    let escape = false
    for (let i = start; i < html.length; i++) {
      const ch = html[i]
      if (inString) {
        if (escape) escape = false
        else if (ch === '\\') escape = true
        else if (ch === '"') inString = false
      } else {
        if (ch === '"') inString = true
        else if (ch === '{') depth++
        else if (ch === '}') {
          depth--
          if (depth === 0) {
            try {
              return JSON.parse(html.slice(start, i + 1))
            } catch {
              return null
            }
          }
        }
      }
    }
  }
  return null
}

function collectRenderers(node: unknown, keys: string[], out: Array<Record<string, unknown>>): void {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const item of node) collectRenderers(item, keys, out)
    return
  }
  const rec = node as Record<string, unknown>
  for (const key of keys) {
    if (rec[key] && typeof rec[key] === 'object') {
      out.push(rec[key] as Record<string, unknown>)
    }
  }
  for (const val of Object.values(rec)) collectRenderers(val, keys, out)
}

function textOf(obj: unknown): string {
  if (!obj || typeof obj !== 'object') return ''
  const rec = obj as { simpleText?: string; runs?: Array<{ text?: string }> }
  if (typeof rec.simpleText === 'string') return rec.simpleText
  if (Array.isArray(rec.runs)) return rec.runs.map((r) => r.text ?? '').join('')
  return ''
}

function extractLessonsFromInitialData(
  data: unknown,
  rendererKeys: string[],
  limit: number,
  includeShorts = true,
  applyExcludedFilter = false
): Lesson[] {
  const renderers: Array<Record<string, unknown>> = []
  collectRenderers(data, [...rendererKeys, 'lockupViewModel'], renderers)
  const out: Lesson[] = []
  const seen = new Set<string>()
  const titles = new Set<string>()
  for (const r of renderers) {
    let videoId = ''
    let title = ''
    let durationSeconds: number | null = null
    if (typeof r.videoId === 'string') {
      videoId = r.videoId
      title = textOf(r.title).trim() || videoId
      const lengthSeconds = Number(r.lengthSeconds)
      durationSeconds =
        Number.isFinite(lengthSeconds) && lengthSeconds > 0
          ? lengthSeconds
          : parseDurationText(textOf(r.lengthText))
    } else if (r.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
      const cmd = (r.rendererContext as { commandContext?: { onTap?: { innertubeCommand?: { watchEndpoint?: { videoId?: string } } } } } | undefined)
        ?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId
      videoId = typeof r.contentId === 'string' && r.contentId.length === 11 ? r.contentId : typeof cmd === 'string' ? cmd : ''
      const meta = (r.metadata as { lockupMetadataViewModel?: { title?: { content?: string } } } | undefined)?.lockupMetadataViewModel
      title = (meta?.title?.content ?? '').trim() || videoId
      durationSeconds = parseDurationText(lockupDurationText(r))
    }
    if (!videoId || seen.has(videoId)) continue
    if (title === videoId) continue
    if (applyExcludedFilter && excludedLesson(title)) continue
    if (!includeShorts && typeof durationSeconds === 'number' && durationSeconds > 0 && durationSeconds < 150) {
      continue
    }
    if (!applyExcludedFilter) {
      if (titles.has(title)) continue
      titles.add(title)
    }
    seen.add(videoId)
    out.push({
      videoId,
      title,
      durationSeconds,
      url: `https://www.youtube.com/watch?v=${videoId}`
    })
    if (out.length >= limit) break
  }
  return out
}

async function fetchHtml(url: string, timeoutMs = 15_000): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': UA,
        'Accept-Language': 'ar,en;q=0.5'
      }
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.text()
  } finally {
    clearTimeout(timer)
  }
}

/** Fetch direct audio episodes from an official Podcast RSS feed (zero yt-dlp). */
export async function fetchRssLessons(rssUrl: string, limit = 120): Promise<Lesson[]> {
  const xml = await fetchHtml(rssUrl, 15_000)
  const episodes = parsePodcastRss(xml, Math.max(1, Math.min(200, limit)))
  if (episodes.length === 0) {
    throw new Error(bi('ملقيناش حلقات صوتية في رابط البودكاست ده.', 'empty rss feed'))
  }
  return episodes
}

/** Fetch playlist lessons without needing yt-dlp: HTML ytInitialData -> RSS -> yt-dlp fallback. */
export async function fetchSeriesLessons(
  playlistId: string,
  options: { tool: YtDlpTool | null; cookiesFromBrowser?: string | null; limit?: number }
): Promise<Lesson[]> {
  const limit = Math.max(1, Math.min(120, options.limit ?? 80))

  // 1. Public playlist page (yields up to 100 entries + durations, no binary needed)
  try {
    const html = await fetchHtml(`https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}&hl=ar`)
    const data = extractYtInitialData(html)
    if (data) {
      const lessons = extractLessonsFromInitialData(data, ['playlistVideoRenderer'], limit, true, true)
      if (lessons.length > 0) return lessons
    }
  } catch {
    // try RSS next
  }

  // 2. Public YouTube Atom feed (fast, 15 newest items)
  try {
    const xml = await fetchHtml(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`)
    const parsed = parseAtomFeed(xml, limit).filter((l) => !excludedLesson(l.title))
    if (parsed.length > 0) return parsed
  } catch {
    // try yt-dlp fallback if present
  }

  // 3. Isolated yt-dlp fallback if installed
  if (options.tool) {
    const summary = await listPlaylistInfo(`https://www.youtube.com/playlist?list=${playlistId}`, {
      tool: options.tool,
      cookiesFromBrowser: options.cookiesFromBrowser ?? null,
      previewLimit: Math.min(100, limit)
    })
    return summary.entries
      .filter((entry) => entry.id && entry.title !== entry.id && !excludedLesson(entry.title))
      .map((entry) => ({
        videoId: entry.id!,
        title: entry.title,
        durationSeconds: entry.durationSeconds,
        url: entry.url ?? `https://www.youtube.com/watch?v=${entry.id}`
      }))
  }

  throw new Error(bi('مش قادرين نجيب قائمة الحلقات دلوقتي. اتأكد من الاتصال وجرّب تاني.', 'playlist fetch failed'))
}

/**
 * Fetch a page of lessons for a channel or playlist source.
 * Uses yt-dlp for full paged reads when available (supporting unlimited «حمّل المزيد»),
 * and falls back cleanly to public YouTube HTML (with lockupViewModel) / Atom RSS
 * when yt-dlp is absent or fails.
 */
export async function fetchChannelLessons(channel: Channel, options: LessonsOptions): Promise<LessonsPage> {
  const count = Math.max(1, Math.min(200, options.count ?? options.limit ?? LESSONS_PAGE_SIZE))
  const start = Math.max(1, Math.round(options.start ?? 1))

  // Official Podcast RSS feed (direct licensed MP3/M4A audio — zero YouTube / zero yt-dlp).
  if (channel.url && !isYouTubeUrl(channel.url)) {
    const items = await fetchRssLessons(channel.url, count)
    return { lessons: items, total: items.length, hasMore: false, hidden: 0 }
  }

  const playlist = isPlaylistSource(channel)
  const plMatch = /[?&]list=([\w-]{10,})/.exec(channel.url)

  const tryPublic = async (): Promise<LessonsPage> => {
    if (plMatch) {
      const items = await fetchSeriesLessons(plMatch[1], { tool: null, limit: Math.min(100, count) })
      return { lessons: items, total: null, hasMore: false, hidden: 0 }
    }
    try {
      const html = await fetchHtml(`${channelFeedUrl(channel, false)}?hl=ar`)
      const data = extractYtInitialData(html)
      if (data) {
        const out = extractLessonsFromInitialData(data, ['videoRenderer'], count, options.includeShorts === true, false)
        if (out.length > 0) return { lessons: out, total: null, hasMore: false, hidden: 0 }
      }
    } catch {
      // fall through to RSS
    }

    if (channel.channelId) {
      try {
        const xml = await fetchHtml(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel.channelId)}`)
        const parsed = parseAtomFeed(xml, count)
        if (parsed.length > 0) return { lessons: parsed, total: null, hasMore: false, hidden: 0 }
      } catch {
        // fall through
      }
    }
    return { lessons: [], total: null, hasMore: false, hidden: 0 }
  }

  if (options.tool) {
    const lists: string[] = [channelFeedUrl(channel, false)]
    if (!playlist && options.includeShorts) lists.push(channelFeedUrl(channel, true))
    const lessons: Lesson[] = []
    const seen = new Set<string>()
    const titles = new Set<string>()
    let lastError: Error | null = null
    let total: number | null = null
    let hidden = 0
    let readRaw = 0

    for (const url of lists) {
      try {
        const summary = await listPlaylistInfo(url, {
          tool: options.tool,
          cookiesFromBrowser: options.cookiesFromBrowser ?? null,
          previewLimit: count,
          startIndex: start
        })
        if (total === null && summary.countExact) total = summary.count
        readRaw += summary.entries.length
        for (const entry of summary.entries) {
          if (!entry.id || seen.has(entry.id)) continue
          if (entry.title === entry.id) {
            hidden += 1
            continue
          }
          if (playlist && excludedLesson(entry.title)) {
            hidden += 1
            continue
          }
          if (!playlist) {
            if (!options.includeShorts && typeof entry.durationSeconds === 'number' && entry.durationSeconds > 0 && entry.durationSeconds < 150) {
              continue
            }
            const titleKey = (entry.title ?? '').trim()
            if (titleKey && titles.has(titleKey)) continue
            if (titleKey) titles.add(titleKey)
          }
          seen.add(entry.id)
          lessons.push({
            videoId: entry.id,
            title: entry.title,
            durationSeconds: entry.durationSeconds,
            url: entry.url ?? `https://www.youtube.com/watch?v=${entry.id}`
          })
        }
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err))
      }
    }
    if (lessons.length > 0) {
      const read = start - 1 + lessons.length + hidden
      return {
        lessons,
        total,
        hasMore: total !== null ? read < total : readRaw >= count,
        hidden
      }
    }
    if (start === 1) {
      const pub = await tryPublic()
      if (pub.lessons.length > 0) return pub
    }
    if (lastError) throw lastError
    return { lessons: [], total, hasMore: false, hidden }
  }

  if (start === 1) {
    const pub = await tryPublic()
    if (pub.lessons.length > 0) return pub
  }
  throw new Error(bi('مش قادرين نجيب دروس القناة دلوقتي. اتأكد من الاتصال وجرّب تاني.', 'channel fetch failed'))
}

/** Resolve a channel, playlist, or podcast RSS feed from any link or handle; works with or without yt-dlp. */
export async function describeChannel(
  input: string,
  tool: YtDlpTool | null,
  cookiesFromBrowser?: string | null
): Promise<Channel> {
  const parsed = parseChannelInput(input)

  // Official Podcast RSS feed
  if (parsed.kind === 'rss') {
    let title = parsed.fallbackName
    try {
      const xml = await fetchHtml(parsed.url, 15_000)
      const feedTitle = extractRssFeedTitle(xml)
      if (feedTitle) title = feedTitle
      const items = parsePodcastRss(xml, 1)
      if (items.length === 0) {
        throw new Error(bi('رابط البودكاست ده مفيهوش حلقات صوتية.', 'no rss items'))
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('حلقات')) throw err
      throw new Error(bi('مش قادرين نوصل لرابط البودكاست ده. اتأكد من الرابط والاتصال وجرّب تاني.', String(err)))
    }
    return {
      id: parsed.id,
      name: title,
      url: parsed.url,
      channelId: null,
      verified: false,
      userAdded: true,
      note: 'بودكاست صوتي أضفته بنفسك',
      category: 'بودكاست',
      person: title,
      addedAt: Date.now()
    }
  }

  let name = ''
  let resolvedChannelId = parsed.channelId

  if (tool) {
    try {
      const summary = await listPlaylistInfo(parsed.url, {
        tool,
        cookiesFromBrowser: cookiesFromBrowser ?? null,
        previewLimit: 1
      })
      name = summary.title.replace(/\s*-\s*(Videos|فيديوهات)\s*$/i, '').trim()
    } catch {
      // fall back to direct HTML metadata
    }
  }

  if (!name || (!resolvedChannelId && parsed.kind === 'channel')) {
    try {
      const html = await fetchHtml(`${parsed.url}${parsed.url.includes('?') ? '&' : '?'}hl=ar`)
      if (parsed.kind === 'channel') {
        const cidMatch = /"externalId":"(UC[\w-]{20,})"/.exec(html) ?? /"channelId":"(UC[\w-]{20,})"/.exec(html)
        if (cidMatch) resolvedChannelId = cidMatch[1]
      }
      const titleMatch = /<meta property="og:title" content="([^"]+)"/.exec(html) ?? /<title>([^<]+)<\/title>/.exec(html)
      if (titleMatch) {
        name = decodeXmlEntities(titleMatch[1]).replace(/\s*-\s*YouTube\s*$/i, '').trim()
      }
    } catch {
      // Fall back cleanly to fallbackName when playlist/channel URL itself is valid
    }
  }

  const finalId = parsed.kind === 'playlist' ? parsed.id : (resolvedChannelId ?? parsed.id)
  const finalName = name || parsed.fallbackName

  return {
    id: finalId,
    name: finalName,
    url: parsed.url,
    channelId: resolvedChannelId,
    verified: false,
    userAdded: true,
    note: parsed.kind === 'playlist' ? 'قائمة تشغيل أضفتها بنفسك' : 'قناة أضفتها بنفسك',
    category: 'قنواتك',
    person: finalName,
    addedAt: Date.now()
  }
}
