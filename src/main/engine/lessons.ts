import type { Channel, Lesson } from '../../shared/types.js'
import { listPlaylistInfo, type YtDlpTool } from './ytdlp.js'
import { excludedLesson } from './lesson-filter.js'

/**
 * The address the app lists a channel from.
 *
 * `…/videos` is the tab a channel keeps its uploads on. Shorts live on their
 * own tab, so a lessons list built from here does not pick them up unless the
 * shorts list is asked for on purpose.
 */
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
  tool: YtDlpTool
  cookiesFromBrowser?: string | null
  /** First item to read, 1-based. */
  start?: number
  /** How many items this page holds. */
  count?: number
  includeShorts?: boolean
}

/** How much of a list is read at a time. Nothing is capped: the list is paged. */
export const LESSONS_PAGE_SIZE = 100

export interface LessonsPage {
  lessons: Lesson[]
  /** How many items the source reports, when it says. */
  total: number | null
  hasMore: boolean
  /** Items the source lists but cannot serve any more (deleted uploads). */
  hidden: number
}

/**
 * Read a channel's newest uploads without downloading anything and without an
 * API key: yt-dlp lists the tab, we keep the ids and titles.
 */
/** Bumped when the way lessons are listed changes, so old caches are ignored. */
export const LESSONS_CACHE_VERSION = 3

export async function fetchChannelLessons(channel: Channel, options: LessonsOptions): Promise<LessonsPage> {
  const count = Math.max(1, Math.min(200, options.count ?? LESSONS_PAGE_SIZE))
  const start = Math.max(1, Math.round(options.start ?? 1))
  const playlist = isPlaylistSource(channel)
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
        startIndex: start,
        ffmpegAvailable: false
      })
      if (total === null && summary.countExact) total = summary.count
      readRaw += summary.entries.length
      for (const entry of summary.entries) {
        if (!entry.id || seen.has(entry.id)) continue
        // A playlist outlives its uploads: a dead entry comes back with no title
        // at all, and the lister falls back to the id. It cannot play, so it is
        // never listed.
        if (entry.title === entry.id) {
          hidden += 1
          continue
        }
        // A playlist he picked is taken whole, minus what he asked to keep out.
        if (playlist && excludedLesson(entry.title)) {
          hidden += 1
          continue
        }
        // A playlist he picked is taken whole: every item in it is a lesson he
        // asked for, whatever its length or title.
        if (!playlist) {
          // A course tab fills with clips otherwise: the newest item on some of
          // these channels is under a minute. Keep lessons, drop the clips, and
          // drop a repeated upload of the same title.
          if (typeof entry.durationSeconds === 'number' && entry.durationSeconds > 0 && entry.durationSeconds < 150) continue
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

  if (lessons.length === 0 && lastError) throw lastError
  const read = start - 1 + lessons.length
  return {
    lessons,
    total,
    // A channel tab does not always report a total, so a full page is the
    // signal that there is another one to read.
    hasMore: total !== null ? read < total : start - 1 + readRaw >= count,
    hidden
  }
}

/** Resolve a channel's display name and id from a link or a handle. */
export async function describeChannel(input: string, tool: YtDlpTool): Promise<Channel> {
  const raw = input.trim()
  const fromChannelUrl = /youtube\.com\/channel\/(UC[\w-]{20,})/.exec(raw)
  const url = /^https?:\/\//i.test(raw)
    ? raw
    : `https://www.youtube.com/${raw.startsWith('@') ? raw : `@${raw}`}`

  const summary = await listPlaylistInfo(`${url.replace(/\/+$/, '')}/videos`, {
    tool,
    previewLimit: 1,
    ffmpegAvailable: false
  })
  const name = summary.title.replace(/\s*-\s*(Videos|فيديوهات)\s*$/i, '').trim()
  return {
    id: fromChannelUrl ? fromChannelUrl[1] : url,
    name: name || url,
    url: `${url.replace(/\/+$/, '')}/videos`,
    channelId: fromChannelUrl ? fromChannelUrl[1] : null,
    verified: false,
    note: null,
    addedAt: Date.now()
  }
}
