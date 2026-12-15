import type { DownloadJob, DownloadSourceKind, Settings } from '../../../shared/types.js'
import type { ProgressUpdate } from '../types.js'

export interface DownloadRunContext {
  destDir: string
  toolsDir: string
  bundledDir: string | null
  settings: Settings
  onProgress: (update: ProgressUpdate) => void
  onLog: (line: string) => void
  shouldStop: () => boolean
}

export interface DownloadAdapterResult {
  filePath: string | null
  stopped: boolean
  alreadyPresent?: boolean
}

/**
 * Every download source sits behind this interface.
 * Licensed HTTP sources run first; the YouTube layer stays completely isolated
 * so a breakage there can never affect the rest of the app.
 */
export interface DownloadAdapter {
  readonly kind: DownloadSourceKind
  canHandle(job: DownloadJob): boolean
  download(job: DownloadJob, ctx: DownloadRunContext): Promise<DownloadAdapterResult>
}
