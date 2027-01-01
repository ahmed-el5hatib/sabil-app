import { randomUUID } from 'node:crypto'
import * as fs from 'node:fs'
import type { DownloadJob, DownloadRequest, Settings } from '../../shared/types.js'
import { bi } from '../../shared/i18n-error.js'
import { licensedDownloadAdapter } from './downloads/licensed.js'
import { cleanupFailedLeftovers } from './downloads/leftovers.js'
import type { DownloadAdapter } from './downloads/types.js'
import { youtubeDownloadAdapter } from './downloads/youtube.js'
import { readJson, writeJson } from './store.js'

export interface QueueDeps {
  toolsDir: string
  bundledDir: string | null
  stateFile?: string | null
  settings: () => Settings
  emit: (jobs: DownloadJob[]) => void
  /** Licensed sources always precede the isolated YouTube adapter. */
  adapters?: DownloadAdapter[]
}

/**
 * Persistent download queue: licensed sources first, YouTube isolated behind
 * its own adapter. Survives restarts so downloaded files play offline.
 */
export class DownloadQueue {
  private jobs: DownloadJob[] = []
  private stopped = new Set<string>()
  private running = 0
  private adapters: DownloadAdapter[]
  private deps: QueueDeps

  constructor(deps: QueueDeps) {
    this.deps = deps
    this.adapters = deps.adapters ?? [licensedDownloadAdapter, youtubeDownloadAdapter]
    this.restore()
  }

  private restore(): void {
    if (!this.deps.stateFile) return
    const saved = readJson<DownloadJob[]>(this.deps.stateFile, [])
    if (!Array.isArray(saved)) return
    this.jobs = saved
      .filter((job) => job && typeof job.id === 'string' && typeof job.url === 'string')
      .map((job) => {
        // Jobs that were mid-flight when the app closed stay resumable as stopped.
        if (job.status === 'running' || job.status === 'queued') {
          return { ...job, status: 'stopped' as const, speed: 0, etaSeconds: null }
        }
        return job
      })
      .slice(0, 200)
  }

  private persist(): void {
    if (!this.deps.stateFile) return
    writeJson(this.deps.stateFile, this.jobs.slice(0, 200))
  }

  list(): DownloadJob[] {
    return this.jobs.map((job) => ({ ...job }))
  }

  /** Locate a completed local file on disk by videoId or URL for offline playback. */
  findLocalFile(videoIdOrUrl: string): string | null {
    const needle = String(videoIdOrUrl ?? '').trim()
    if (!needle) return null
    for (const job of this.jobs) {
      if (job.status !== 'done' || !job.filePath) continue
      const match =
        job.videoId === needle ||
        job.url === needle ||
        (needle.length >= 6 && job.url.includes(needle))
      if (!match) continue
      try {
        if (fs.existsSync(job.filePath) && fs.statSync(job.filePath).size > 0) {
          return job.filePath
        }
      } catch {
        // file moved or deleted
      }
    }
    return null
  }

  start(request: DownloadRequest): DownloadJob {
    const existing = this.jobs.find(
      (job) => job.url === request.url && job.scope === request.scope && (job.status === 'queued' || job.status === 'running')
    )
    if (existing) return { ...existing }

    const job: DownloadJob = {
      id: randomUUID(),
      url: request.url,
      videoId: request.videoId ?? null,
      title: request.title,
      channel: request.channel ?? null,
      scope: request.scope,
      quality: request.quality,
      audioOnly: request.audioOnly,
      sourceKind: request.sourceKind,
      status: 'queued',
      downloaded: 0,
      total: null,
      speed: 0,
      etaSeconds: null,
      filePath: null,
      error: null,
      log: [],
      createdAt: Date.now(),
      finishedAt: null
    }
    this.jobs.unshift(job)
    this.persist()
    this.publish()
    void this.pump()
    return { ...job }
  }

  stop(id: string): void {
    this.stopped.add(id)
    const job = this.jobs.find((item) => item.id === id)
    if (!job) return
    if (job.status === 'queued') {
      job.status = 'stopped'
      job.finishedAt = Date.now()
      this.persist()
    }
    this.publish()
  }

  retry(id: string): void {
    const job = this.jobs.find((item) => item.id === id)
    if (!job) return
    this.stopped.delete(id)
    job.status = 'queued'
    job.error = null
    job.speed = 0
    job.etaSeconds = null
    job.finishedAt = null
    this.persist()
    this.publish()
    void this.pump()
  }

  remove(id: string): void {
    this.stopped.add(id)
    const job = this.jobs.find((item) => item.id === id)
    if (job && job.status !== 'running' && job.status !== 'queued') {
      // الملف اللي المستخدم طلبه مش بنمسحه؛ بنمسح بس المؤقت بتاع المهمة اللي
      // فشلت أو اتوقفت (شوف leftovers.ts). المهمة اللي لسه بتشتغل ملفها في إيد
      // التنزيل، فمابنلمسوش هنا — الـrun هيلمّه بعد ما يسيب الملف.
      try {
        cleanupFailedLeftovers(job, this.deps.settings().downloadDir)
      } catch {
        // التنظيف مش سبب يفشّل الإزالة
      }
    }
    this.jobs = this.jobs.filter((job) => job.id !== id)
    this.persist()
    this.publish()
  }

  private publish(): void {
    this.deps.emit(this.list())
  }

  private async pump(): Promise<void> {
    const settings = this.deps.settings()
    while (this.running < settings.maxConcurrent) {
      const next = this.jobs.filter((job) => job.status === 'queued').pop()
      if (!next) return
      this.running++
      void this.run(next).finally(() => {
        this.running--
        void this.pump()
      })
    }
  }

  private async run(job: DownloadJob): Promise<void> {
    const settings = this.deps.settings()
    job.status = 'running'
    job.error = null
    this.persist()
    this.publish()

    try {
      const adapter = this.adapters.find((candidate) => candidate.canHandle(job))
      if (!adapter) {
        throw new Error(bi('الرابط ده مش مدعوم للتنزيل دلوقتي.', 'unsupported download url'))
      }
      job.sourceKind = adapter.kind

      const result = await adapter.download(job, {
        destDir: settings.downloadDir,
        toolsDir: this.deps.toolsDir,
        bundledDir: this.deps.bundledDir,
        settings,
        onProgress: (update) => {
          job.downloaded = update.downloaded
          job.total = update.total
          job.speed = update.speed
          job.etaSeconds = update.etaSeconds
          this.publish()
        },
        onLog: (line) => {
          job.log = [...job.log.slice(-40), line]
        },
        shouldStop: () => this.stopped.has(job.id)
      })

      if (result.stopped) {
        job.status = 'stopped'
      } else {
        job.status = 'done'
        job.filePath = result.filePath
        job.downloaded = job.total ?? job.downloaded
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      job.error = message
      job.status = this.stopped.has(job.id) ? 'stopped' : 'failed'
    } finally {
      job.finishedAt = Date.now()
      job.speed = 0
      // لو المهمة اتشالت من القايمة وهي لسه بتشتغل، سجلها راح ومفيش حاجة تكمّل
      // منه — بننضّف مؤقتها دلوقتي، بعد ما التنزيل ساب الملف.
      if (job.status !== 'done' && !this.jobs.includes(job)) {
        try {
          cleanupFailedLeftovers(job, settings.downloadDir)
        } catch {
          // التنظيف مش سبب يفشّل التنزيل
        }
      }
      this.persist()
      this.publish()
    }
  }
}
