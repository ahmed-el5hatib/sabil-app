/**
 * Isolated YouTube download adapter.
 *
 * Everything yt-dlp/ffmpeg-specific stays behind this module so any YouTube
 * change or missing helper binary stays strictly contained and never affects
 * licensed sources or the rest of the app.
 */
import type { DownloadJob } from '../../../shared/types.js'
import { bi } from '../../../shared/i18n-error.js'
import { audioSelector, qualitySelector, type AudioChoice, type DownloadPlan } from '../../../shared/video-plan.js'
import { downloadVideo, friendlyVideoError, resolveFfmpeg, resolveYtDlp } from '../ytdlp.js'
import type { DownloadAdapter, DownloadAdapterResult, DownloadRunContext } from './types.js'

function isYouTubeUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '')
    return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be' || host === 'youtube-nocookie.com'
  } catch {
    return false
  }
}

export const youtubeDownloadAdapter: DownloadAdapter = {
  kind: 'youtube',

  canHandle(job: DownloadJob): boolean {
    return job.sourceKind === 'youtube' || isYouTubeUrl(job.url)
  },

  async download(job: DownloadJob, ctx: DownloadRunContext): Promise<DownloadAdapterResult> {
    const tool = await resolveYtDlp({
      configuredPath: ctx.settings.ytdlpPath,
      toolsDir: ctx.toolsDir,
      bundledDir: ctx.bundledDir
    })
    if (!tool) {
      throw new Error(bi('أداة التنزيل من يوتيوب مش متجهّزة لسه. جهّزها من الإعدادات وجرّب تاني.', 'yt-dlp missing'))
    }
    const ffmpeg = await resolveFfmpeg(ctx.settings.ffmpegPath, ctx.toolsDir, ctx.bundledDir)
    const audio: AudioChoice | null = job.audioOnly
      ? ffmpeg
        ? { format: 'mp3', bitrateKbps: 192 }
        : { format: 'native', bitrateKbps: 0 }
      : null
    const selector = audio ? (audioSelector(audio) ?? 'bestaudio/best') : qualitySelector(job.quality)
    const plan: DownloadPlan = { scope: job.scope, audio }

    try {
      const result = await downloadVideo({
        url: job.url,
        destDir: ctx.destDir,
        selector,
        plan,
        tool,
        ffmpegPath: ffmpeg,
        cookiesFromBrowser: ctx.settings.cookiesFromBrowser,
        onProgress: ctx.onProgress,
        onLog: ctx.onLog,
        shouldStop: ctx.shouldStop
      })
      return {
        filePath: result.filePath,
        stopped: result.stopped,
        alreadyPresent: result.alreadyPresent
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      throw new Error(friendlyVideoError(message))
    }
  }
}
