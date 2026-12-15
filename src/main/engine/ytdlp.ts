import { spawn } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { ProgressUpdate } from './types.js'
import { parsePlaylistDump, planArgs, type DownloadPlan, type PlaylistSummary } from '../../shared/video-plan.js'
import { bi } from '../../shared/i18n-error.js'
import { isVerifiedTool } from './tool-integrity.js'

export interface YtDlpTool {
  command: string
  args: string[]
  how: string
  version: string | null
  path: string | null
}

export interface ResolveOptions {
  configuredPath?: string | null
  toolsDir?: string | null
  bundledDir?: string | null
}

const WINDOWS = process.platform === 'win32'

function isExecutableFile(candidate: string): boolean {
  try {
    return fs.statSync(candidate).isFile()
  } catch {
    return false
  }
}

function runQuiet(command: string, args: string[], timeoutMs = 15_000): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let child
    try {
      child = spawn(command, args, { windowsHide: true })
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: String(err) })
      return
    }
    const timer = setTimeout(() => {
      child.kill()
      resolve({ code: -1, stdout, stderr: `${stderr}\n(timed out)` })
    }, timeoutMs)
    child.stdout?.on('data', (d) => {
      stdout += d.toString()
    })
    child.stderr?.on('data', (d) => {
      stderr += d.toString()
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      resolve({ code: -1, stdout, stderr: String(err) })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    })
  })
}

export async function resolveYtDlp(options: ResolveOptions = {}): Promise<YtDlpTool | null> {
  const exeName = WINDOWS ? 'yt-dlp.exe' : 'yt-dlp'
  const candidates: Array<{ command: string; args: string[]; how: string; path: string | null }> = []

  if (options.configuredPath) {
    candidates.push({ command: options.configuredPath, args: [], how: 'محدّد في الإعدادات', path: options.configuredPath })
  }
  if (options.toolsDir) {
    const candidate = path.join(options.toolsDir, exeName)
    if (isExecutableFile(candidate) && (await isVerifiedTool(options.toolsDir, exeName))) {
      candidates.push({ command: candidate, args: [], how: 'متثبّت مع سبيل', path: candidate })
    }
  }
  if (options.bundledDir) {
    const candidate = path.join(options.bundledDir, exeName)
    if (isExecutableFile(candidate)) {
      candidates.push({ command: candidate, args: [], how: 'متثبّت مع سبيل', path: candidate })
    }
  }
  candidates.push({ command: 'yt-dlp', args: [], how: bi('موجود على الجهاز', 'on PATH'), path: null })
  for (const python of WINDOWS ? ['python', 'py'] : ['python3', 'python']) {
    candidates.push({
      command: python,
      args: ['-m', 'yt_dlp'],
      how: bi('وحدة بايثون على الجهاز', `Python module (${python})`),
      path: null
    })
  }

  for (const candidate of candidates) {
    const result = await runQuiet(candidate.command, [...candidate.args, '--version'])
    if (result.code === 0 && /\d{4}\.\d{2}\.\d{2}/.test(result.stdout)) {
      return {
        command: candidate.command,
        args: candidate.args,
        how: candidate.how,
        version: result.stdout.trim().split('\n')[0],
        path: candidate.path
      }
    }
  }
  return null
}

export async function resolveFfmpeg(
  configuredPath?: string | null,
  toolsDir?: string | null,
  bundledDir?: string | null
): Promise<string | null> {
  const exe = WINDOWS ? 'ffmpeg.exe' : 'ffmpeg'
  if (configuredPath && isExecutableFile(configuredPath)) return configuredPath
  if (toolsDir) {
    const candidate = path.join(toolsDir, exe)
    if (isExecutableFile(candidate) && (await isVerifiedTool(toolsDir, exe))) return candidate
  }
  if (bundledDir) {
    const candidate = path.join(bundledDir, exe)
    if (isExecutableFile(candidate)) return candidate
  }
  const pathDirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
  for (const dir of pathDirs) {
    const candidate = path.join(dir, exe)
    if (isExecutableFile(candidate)) return candidate
  }
  return null
}

export interface PlaylistOptions {
  tool: YtDlpTool
  cookiesFromBrowser?: string | null
  timeoutMs?: number
  previewLimit?: number
  /** First entry to read, 1-based, so a long list is read a page at a time. */
  startIndex?: number
}

export async function listPlaylistInfo(url: string, options: PlaylistOptions): Promise<PlaylistSummary> {
  const limit = Math.max(1, Math.min(200, options.previewLimit ?? 25))
  const start = Math.max(1, Math.round(options.startIndex ?? 1))
  const args = [
    ...options.tool.args,
    '--flat-playlist',
    '--dump-single-json',
    '--playlist-start',
    String(start),
    '--playlist-end',
    String(start + limit - 1),
    '--no-warnings',
    '--no-progress',
    '--socket-timeout',
    '20',
    '--extractor-args',
    'youtube:lang=ar'
  ]
  if (options.cookiesFromBrowser) args.push('--cookies-from-browser', options.cookiesFromBrowser)
  args.push(url)

  const result = await runQuiet(options.tool.command, args, options.timeoutMs ?? 90_000)
  if (result.code !== 0) {
    const message = cleanYtDlpError(result.stderr || result.stdout)
    throw new Error(friendlyVideoError(message || 'yt-dlp could not read that list'))
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(result.stdout)
  } catch {
    throw new Error(bi('رجع رد غير متوقّع من المصدر.', 'yt-dlp returned something unexpected for that list'))
  }
  const summary = parsePlaylistDump(parsed as Parameters<typeof parsePlaylistDump>[0], limit)
  if (summary.entries.length === 0) {
    throw new Error(bi('القائمة دي مفيهاش حلقات ظاهرة — ممكن تكون فاضية أو خاصة.', 'empty or private playlist'))
  }
  return summary
}

/** Turn a yt-dlp failure into clear Arabic guidance with zero English UI labels. */
export function friendlyVideoError(message: string): string {
  const raw = message.trim()
  const lower = raw.toLowerCase()
  let hint: [string, string] | null = null
  if (lower.includes('confirm you') && lower.includes('bot')) {
    hint = [
      'يوتيوب طلب تأكيد إنك مش بوت. افتح الإعدادات واختار «كوكيز المتصفح» للمتصفح اللي مسجّل عليه الدخول، وبعدين جرّب تاني.',
      'YouTube asked to confirm you are not a bot.'
    ]
  } else if (lower.includes('sign in') || lower.includes('login required')) {
    hint = [
      'الدرس محتاج تسجيل دخول على يوتيوب. اختار «كوكيز المتصفح» من الإعدادات وجرّب تاني.',
      'The video needs a sign-in.'
    ]
  } else if (/video (is )?unavailable|private video/.test(lower)) {
    hint = ['الدرس ده مش متاح (محذوف أو خاص).', 'The video is not available (removed or private).']
  } else if (lower.includes('is not a valid url') || lower.includes('unsupported url')) {
    hint = ['الرابط ده مش مدعوم.', 'That link is not supported.']
  } else if (lower.includes('ffmpeg')) {
    hint = [
      'التنزيل بالجودة دي محتاج أداة الدمج. جهّز التنزيل من الإعدادات وجرّب تاني.',
      'Requires ffmpeg.'
    ]
  }
  if (!hint) return raw
  return bi(hint[0], `${hint[1]} (${raw})`)
}

export function cleanYtDlpError(text: string): string {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const error = lines.find((line) => /^ERROR:/i.test(line))
  const chosen = error ?? lines[lines.length - 1] ?? ''
  return chosen
    .replace(/^ERROR:\s*/i, '')
    .replace(/\s*See\s+https?:\/\/\S+\s*$/i, '')
    .slice(0, 400)
}

export interface VideoDownloadOptions {
  url: string
  destDir: string
  selector: string
  plan: DownloadPlan
  tool: YtDlpTool
  ffmpegPath?: string | null
  cookiesFromBrowser?: string | null
  onProgress?: (update: ProgressUpdate) => void
  onLog?: (line: string) => void
  shouldStop?: () => boolean
  onChild?: (child: import('node:child_process').ChildProcess) => void
}

export interface VideoDownloadResult {
  filePath: string | null
  filePaths: string[]
  stopped: boolean
  alreadyPresent: boolean
}

export function saysAlreadyDownloaded(line: string): boolean {
  return /has already been downloaded/i.test(line)
}

export function downloadVideo(options: VideoDownloadOptions): Promise<VideoDownloadResult> {
  const { tool } = options
  fs.mkdirSync(options.destDir, { recursive: true })
  const outputTemplate = path.join(options.destDir, '%(title).120B [%(id)s].%(ext)s')
  const args = [
    ...tool.args,
    ...planArgs(options.plan),
    '--newline',
    '--progress',
    '--no-colors',
    '--no-warnings',
    '--no-simulate',
    '--windows-filenames',
    '--continue',
    '--concurrent-fragments',
    '4',
    '--retries',
    '10',
    '--fragment-retries',
    '10',
    '--socket-timeout',
    '20',
    '-f',
    options.selector,
    '-o',
    outputTemplate,
    '--progress-template',
    'sabil:%(progress.status)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s',
    '--print',
    'after_move:SABIL_FILE:%(filepath)s'
  ]
  if (options.ffmpegPath) args.push('--ffmpeg-location', options.ffmpegPath)
  if (options.cookiesFromBrowser) args.push('--cookies-from-browser', options.cookiesFromBrowser)
  args.push(options.url)

  return new Promise((resolve, reject) => {
    const child = spawn(tool.command, args, { windowsHide: true })
    options.onChild?.(child)
    const filePaths: string[] = []
    let stopped = false
    let alreadyPresent = false
    let stderr = ''
    let stdoutBuffer = ''

    const remember = (list: string[], value: string): void => {
      const clean = value.trim()
      if (clean && !list.includes(clean)) list.push(clean)
    }

    const stopPoll = setInterval(() => {
      if (options.shouldStop?.() && !stopped) {
        stopped = true
        child.kill('SIGTERM')
        setTimeout(() => {
          if (!child.killed) child.kill('SIGKILL')
        }, 3000)
      }
    }, 300)

    const handleProgress = (line: string): void => {
      const [status, downloaded, total, estimate, speed, eta] = line.slice(6).split('|')
      const totalBytes = Number(total) || Number(estimate) || null
      const downloadedBytes = Number(downloaded) || 0
      const speedBps = Number(speed) || 0
      options.onProgress?.({
        downloaded: downloadedBytes,
        total: totalBytes,
        speed: speedBps,
        etaSeconds: Number(eta) || null,
        connections: 1
      })
      if (status === 'finished') options.onLog?.('download complete, finishing up')
    }

    const handleLine = (line: string): void => {
      if (line.startsWith('sabil:')) {
        handleProgress(line)
        return
      }
      if (saysAlreadyDownloaded(line)) {
        alreadyPresent = true
        return
      }
      if (line.startsWith('SABIL_FILE:')) {
        remember(filePaths, line.slice('SABIL_FILE:'.length))
        return
      }
      if (line.startsWith('[download] Destination:')) {
        remember(filePaths, line.replace('[download] Destination:', ''))
        return
      }
      if (line.trim()) options.onLog?.(line.trim().slice(0, 300))
    }

    const handleStream = (chunk: Buffer): void => {
      stdoutBuffer += chunk.toString()
      const lines = stdoutBuffer.split(/\r\n|\r|\n/)
      stdoutBuffer = lines.pop() ?? ''
      for (const line of lines) handleLine(line)
    }

    child.stdout?.on('data', handleStream)
    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString()
      stderr += text
      if (stderr.length > 20_000) stderr = stderr.slice(-20_000)
      for (const line of text.split(/\r\n|\r|\n/)) {
        if (line.startsWith('sabil:')) handleProgress(line)
      }
    })

    child.on('error', (err) => {
      clearInterval(stopPoll)
      reject(new Error(bi('مش قادرين نشغّل أداة التنزيل دلوقتي.', err.message)))
    })

    child.on('close', (code) => {
      clearInterval(stopPoll)
      if (stdoutBuffer) handleLine(stdoutBuffer)
      if (stopped) {
        resolve({ filePath: filePaths[filePaths.length - 1] ?? null, filePaths, stopped: true, alreadyPresent })
        return
      }
      if (code !== 0) {
        reject(new Error(cleanYtDlpError(stderr) || `yt-dlp exited with code ${code}`))
        return
      }
      resolve({
        filePath: filePaths[filePaths.length - 1] ?? null,
        filePaths,
        stopped: false,
        alreadyPresent
      })
    })
  })
}
