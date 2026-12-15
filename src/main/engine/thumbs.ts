/**
 * Local disk thumbnail cache for lessons and series.
 *
 * Fetches a YouTube thumbnail from videoId once, saves it atomically under
 * <userData>/thumbs/<videoId>.jpg, and serves it via file:/// offline forever
 * afterwards. When offline or unavailable, returns null so the UI renders a
 * designed Arabic tile (never a grey box).
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'
import { readJson, writeJson } from './store.js'

const inflight = new Map<string, Promise<string | null>>()
const seriesInflight = new Map<string, Promise<string | null>>()

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

function validVideoId(id: string): boolean {
  return /^[\w-]{11}$/.test(id)
}

function validPlaylistId(id: string): boolean {
  return /^[\w-]{10,}$/.test(id)
}

function existingThumb(thumbsDir: string, videoId: string): string | null {
  const file = path.join(thumbsDir, `${videoId}.jpg`)
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > 400) {
      return pathToFileURL(file).href
    }
  } catch {
    // ignore stat error
  }
  return null
}

async function fetchBytes(url: string, timeoutMs = 10_000): Promise<Buffer | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': UA } })
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return buf.byteLength > 400 ? buf : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function getThumbUrl(videoId: string, thumbsDir: string): Promise<string | null> {
  if (!validVideoId(videoId)) return null
  const cached = existingThumb(thumbsDir, videoId)
  if (cached) return cached

  const key = `${thumbsDir}:${videoId}`
  const existing = inflight.get(key)
  if (existing) return existing

  const task = (async (): Promise<string | null> => {
    try {
      const candidates = [
        `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
      ]
      for (const url of candidates) {
        const bytes = await fetchBytes(url)
        if (!bytes) continue
        fs.mkdirSync(thumbsDir, { recursive: true })
        const target = path.join(thumbsDir, `${videoId}.jpg`)
        const tmp = `${target}.part`
        fs.writeFileSync(tmp, bytes)
        fs.renameSync(tmp, target)
        return pathToFileURL(target).href
      }
      return null
    } catch {
      return null
    } finally {
      inflight.delete(key)
    }
  })()

  inflight.set(key, task)
  return task
}

export function rememberSeriesVideoId(thumbsDir: string, playlistId: string, videoId: string): void {
  if (!validPlaylistId(playlistId) || !validVideoId(videoId)) return
  const mapFile = path.join(thumbsDir, 'series-map.json')
  const map = readJson<Record<string, string>>(mapFile, {})
  if (map[playlistId] === videoId) return
  map[playlistId] = videoId
  writeJson(mapFile, map)
}

export async function getSeriesThumbUrl(
  playlistId: string,
  thumbsDir: string,
  seriesCacheDir: string
): Promise<string | null> {
  if (!validPlaylistId(playlistId)) return null
  const mapFile = path.join(thumbsDir, 'series-map.json')
  const map = readJson<Record<string, string>>(mapFile, {})
  if (map[playlistId]) {
    return getThumbUrl(map[playlistId], thumbsDir)
  }

  // Check if series episodes are already cached on disk
  const cachedSeries = readJson<{ lessons?: Array<{ videoId?: string }> }>(
    path.join(seriesCacheDir, `${playlistId}.json`),
    {}
  )
  const firstCached = cachedSeries.lessons?.find((entry) => entry.videoId && validVideoId(entry.videoId))?.videoId
  if (firstCached) {
    rememberSeriesVideoId(thumbsDir, playlistId, firstCached)
    return getThumbUrl(firstCached, thumbsDir)
  }

  const key = `${thumbsDir}:pl:${playlistId}`
  const running = seriesInflight.get(key)
  if (running) return running

  const task = (async (): Promise<string | null> => {
    try {
      // Lightweight RSS lookup for the playlist's representative videoId
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8_000)
      let videoId: string | null = null
      try {
        const res = await fetch(
          `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`,
          { signal: controller.signal, headers: { 'User-Agent': UA } }
        )
        if (res.ok) {
          const xml = await res.text()
          const match = /<yt:videoId>([\w-]{11})<\/yt:videoId>/.exec(xml)
          if (match) videoId = match[1]
        }
      } finally {
        clearTimeout(timer)
      }
      if (!videoId) return null
      rememberSeriesVideoId(thumbsDir, playlistId, videoId)
      return await getThumbUrl(videoId, thumbsDir)
    } catch {
      return null
    } finally {
      seriesInflight.delete(key)
    }
  })()

  seriesInflight.set(key, task)
  return task
}
