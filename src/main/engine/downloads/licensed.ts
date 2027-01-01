/**
 * Licensed direct-HTTP download adapter (mp3quran.net, archive.org, sheikhs' own sites).
 *
 * Supports HTTP Range resume over `.part` files, real byte/speed/ETA progress,
 * atomic rename on completion, and zero external binary dependency.
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { DownloadJob } from '../../../shared/types.js'
import { bi } from '../../../shared/i18n-error.js'
import { httpRequest } from '../http.js'
import type { DownloadAdapter, DownloadAdapterResult, DownloadRunContext } from './types.js'

const LICENSED_HOSTS = [
  'mp3quran.net',
  'archive.org',
  'feeds.soundcloud.com',
  'anchor.fm',
  'cloudfront.net',
  'omny.fm',
  'omnycontent.com',
  'simplecast.com',
  'pscrb.fm',
  'podtrac.com',
  'rss.com',
  'buzzsprout.com',
  'spreaker.com'
]
const MEDIA_EXT = /\.(mp3|m4a|ogg|opus|wav|aac|mp4|webm)(\?.*)?$/i

function isLicensedUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    if (LICENSED_HOSTS.some((known) => host === known || host.endsWith(`.${known}`))) return true
    if (host.includes('youtube.com') || host === 'youtu.be' || host.includes('youtube-nocookie.com')) return false
    return MEDIA_EXT.test(parsed.pathname)
  } catch {
    return false
  }
}

function safeName(title: string, fallbackExt: string): string {
  const clean = title
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110)
  return `${clean || 'درس'}${fallbackExt}`
}

function extFromUrl(rawUrl: string): string {
  try {
    const m = MEDIA_EXT.exec(new URL(rawUrl).pathname)
    return m ? `.${m[1].toLowerCase()}` : '.mp3'
  } catch {
    return '.mp3'
  }
}

/**
 * المسار اللي الملف بينزل عليه في مجلد التنزيلات. الحساب في مكان واحد عشان
 * التنظيف بعد كده يعرف يوصل للملف المؤقت بنفس الطريقة بالظبط.
 */
export function licensedTargetPath(job: DownloadJob, destDir: string): string {
  const ext = extFromUrl(job.url)
  const idTag = job.videoId ? ` [${job.videoId.replace(/[^\w-]/g, '_')}]` : ''
  return path.join(destDir, safeName(`${job.title}${idTag}`, ext))
}

/** الملف المؤقت اللي بيتكتب فيه أثناء التنزيل (بيتحوّل للمسار النهائي لما يكتمل). */
export function licensedTempPath(job: DownloadJob, destDir: string): string {
  return `${licensedTargetPath(job, destDir)}.part`
}

export const licensedDownloadAdapter: DownloadAdapter = {
  kind: 'licensed',

  canHandle(job: DownloadJob): boolean {
    return job.sourceKind === 'licensed' || isLicensedUrl(job.url)
  },

  async download(job: DownloadJob, ctx: DownloadRunContext): Promise<DownloadAdapterResult> {
    fs.mkdirSync(ctx.destDir, { recursive: true })
    const target = licensedTargetPath(job, ctx.destDir)
    const tmp = `${target}.part`

    if (fs.existsSync(target) && fs.statSync(target).size > 0) {
      return { filePath: target, stopped: false, alreadyPresent: true }
    }

    let existingBytes = 0
    try {
      if (fs.existsSync(tmp)) existingBytes = fs.statSync(tmp).size
    } catch {
      existingBytes = 0
    }

    const headers: Record<string, string> = {}
    if (existingBytes > 0) headers['Range'] = `bytes=${existingBytes}-`

    const res = await httpRequest(job.url, { headers, timeoutMs: 30_000 })
    const status = res.statusCode ?? 0
    if (status === 416 && existingBytes > 0) {
      res.resume()
      fs.renameSync(tmp, target)
      return { filePath: target, stopped: false }
    }
    if (status >= 400) {
      res.resume()
      throw new Error(bi(`المصدر رفض التنزيل (رمز ${status}).`, `HTTP ${status}`))
    }

    const resumed = status === 206 && existingBytes > 0
    const baseOffset = resumed ? existingBytes : 0
    const contentLength = res.headers['content-length'] ? Number(res.headers['content-length']) : null
    const total = contentLength && Number.isFinite(contentLength) ? baseOffset + contentLength : null

    const out = fs.createWriteStream(tmp, { flags: resumed ? 'a' : 'w' })
    let downloaded = baseOffset
    const startedAt = Date.now()
    let lastEmit = 0

    return new Promise((resolve, reject) => {
      let stopped = false

      const finishError = (err: Error): void => {
        out.destroy()
        res.destroy()
        reject(err)
      }

      res.on('data', (chunk: Buffer) => {
        if (ctx.shouldStop()) {
          stopped = true
          res.destroy()
          out.end(() => resolve({ filePath: null, stopped: true }))
          return
        }
        downloaded += chunk.length
        if (!out.write(chunk)) {
          res.pause()
          out.once('drain', () => res.resume())
        }
        const now = Date.now()
        if (now - lastEmit >= 200) {
          lastEmit = now
          const elapsed = Math.max(0.2, (now - startedAt) / 1000)
          const speed = Math.round((downloaded - baseOffset) / elapsed)
          const etaSeconds = total && speed > 0 ? Math.max(0, Math.round((total - downloaded) / speed)) : null
          ctx.onProgress({ downloaded, total, speed, etaSeconds, connections: 1 })
        }
      })

      res.on('error', (err) => {
        if (stopped) return
        finishError(new Error(bi('الاتصال اتقطع أثناء التنزيل. تقدر تكمّل تاني من مكان ما وقف.', err.message)))
      })

      out.on('error', (err) => finishError(new Error(bi('مقدرناش نحفظ الملف على الجهاز.', err.message))))

      res.on('end', () => {
        if (stopped) return
        out.end(() => {
          try {
            if (total && downloaded < total) {
              reject(new Error(bi('التنزيل وقف ناقص. دوس «جرّب تاني» وهيكمّل من مكان ما وقف.', 'incomplete download')))
              return
            }
            fs.renameSync(tmp, target)
            ctx.onProgress({ downloaded, total: total ?? downloaded, speed: 0, etaSeconds: 0, connections: 1 })
            resolve({ filePath: target, stopped: false })
          } catch (err) {
            reject(new Error(bi('مقدرناش نكمّل حفظ الملف على الجهاز.', err instanceof Error ? err.message : String(err))))
          }
        })
      })
    })
  }
}
