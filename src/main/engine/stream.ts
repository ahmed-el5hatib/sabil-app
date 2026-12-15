/**
 * Isolated fallback stream resolver (cookies-from-browser remedy).
 *
 * Primary live playback uses YouTube's own embed headless behind Sabil's
 * chrome (no proxy, no re-encode, no yt-dlp required). This helper is invoked
 * ONLY when YouTube challenges an embed and the user activates the
 * cookies-from-browser remedy inside the player.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { bi } from '../../shared/i18n-error.js'
import { friendlyVideoError, type YtDlpTool } from './ytdlp.js'

export interface StreamSource {
  url: string
  local: boolean
  kind: 'audio' | 'video'
}

export interface PrepareOptions {
  tool: YtDlpTool
  url: string
  videoId: string
  kind: 'audio' | 'video'
  cacheDir: string
  cookiesFromBrowser?: string | null
  timeoutMs?: number
}

const AUDIO_SELECTOR = 'bestaudio[ext=m4a]/bestaudio/best'
const VIDEO_SELECTOR = 'best[height<=720][acodec!=none]/best[acodec!=none]/best'

/** Return a properly encoded file:/// URL if a cached media file exists for this videoId. */
export function findCachedMedia(cacheDir: string, videoId: string, kind: 'audio' | 'video'): StreamSource | null {
  try {
    if (!fs.existsSync(cacheDir)) return null
    const preferredExts = kind === 'audio' ? ['.m4a', '.mp3', '.opus', '.webm', '.mp4'] : ['.mp4', '.webm', '.mkv']
    const entries = fs.readdirSync(cacheDir).filter((name) => name.startsWith(`${videoId}.`) && !name.endsWith('.part'))
    for (const ext of preferredExts) {
      const match = entries.find((name) => name.endsWith(ext))
      if (match) {
        const full = path.join(cacheDir, match)
        if (fs.statSync(full).size > 0) {
          return { url: pathToFileURL(full).href, local: true, kind }
        }
      }
    }
  } catch {
    // ignore cache errors
  }
  return null
}

/**
 * Resolve a direct playback URL via yt-dlp with the user's browser cookies
 * (remedy path when YouTube challenges the headless embed).
 */
export function resolveWithCookies(options: {
  tool: YtDlpTool
  videoId: string
  kind: 'audio' | 'video'
  cookiesFromBrowser: string
  timeoutMs?: number
}): Promise<StreamSource> {
  const args = [
    ...options.tool.args,
    '--no-playlist',
    '--no-warnings',
    '--no-colors',
    '--socket-timeout',
    '20',
    '--cookies-from-browser',
    options.cookiesFromBrowser,
    '-f',
    options.kind === 'audio' ? AUDIO_SELECTOR : VIDEO_SELECTOR,
    '-g',
    `https://www.youtube.com/watch?v=${options.videoId}`
  ]

  return new Promise((resolve, reject) => {
    let stdout = ''
    let stderr = ''
    let child
    try {
      child = spawn(options.tool.command, args, { windowsHide: true })
    } catch (err) {
      reject(new Error(bi('مش قادرين نفتح الجلسة من المتصفح دلوقتي.', String(err))))
      return
    }
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error(bi('استخدام جلسة المتصفح أخد وقت أطول من المتوقع. جرّب تاني.', 'cookies resolve timed out')))
    }, options.timeoutMs ?? 30_000)

    child.stdout?.on('data', (d) => {
      stdout += d.toString()
    })
    child.stderr?.on('data', (d) => {
      stderr += d.toString()
    })
    child.on('error', () => {
      clearTimeout(timer)
      reject(new Error(bi('مش قادرين نستخدم جلسة المتصفح دلوقتي.', 'spawn failed')))
    })
    child.on('close', () => {
      clearTimeout(timer)
      const url = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => /^https?:\/\//i.test(l))
      if (url) {
        resolve({ url, local: false, kind: options.kind })
        return
      }
      const msg = friendlyVideoError(stderr.trim() || 'no stream url')
      reject(new Error(msg))
    })
  })
}
