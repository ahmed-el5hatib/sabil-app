import { app, BrowserWindow, Menu, Notification, dialog, ipcMain, nativeTheme, session, shell } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'
import channelSeed from '../shared/content/channels.json'
import reciterSeed from '../shared/content/reciters.json'
import seriesData from '../shared/content/series.json'
import wirdData from '../shared/content/wird.json'
import duasData from '../shared/content/duas.json'
import adhkarData from '../shared/content/adhkar.json'
import quranRaw from '../shared/content/quran.json'
import qisasRaw from '../shared/content/qisas.json'
import { extractArchiveId, parseArchiveAudioMetadata } from '../shared/archive.js'
import { buildBackupPayload, parseBackupJson } from '../shared/backup.js'
import { mergeChannels, type SeedChannel } from '../shared/channels.js'
import { findSeriesSource } from '../shared/directory.js'
import { bi, splitBi } from '../shared/i18n-error.js'
import {
  buildMushafMeta,
  buildMushafPage,
  buildSuraPages,
  searchMushaf,
  type QuranDataset
} from '../shared/mushaf.js'
import type {
  AdhkarCategory,
  AppState,
  Channel,
  ChannelLessons,
  DownloadJob,
  DownloadRequest,
  DuaCategory,
  HadithBookId,
  Lesson,
  PlaybackPosition,
  Reflection,
  Settings,
  TafsirBookId,
  ToolState,
  WirdDay,
  WirdItem
} from '../shared/types.js'
import { dateKey, wirdFor } from '../shared/wird.js'
import { cityTimeZoneFor, cityWallDate } from '../shared/prayer.js'
import { installFfmpeg, installYtDlp, installYtDlpNewest } from './engine/install-tools.js'
import * as khatma from './engine/khatma.js'
import { LESSONS_CACHE_VERSION, LESSONS_PAGE_SIZE, describeChannel, fetchChannelLessons, fetchRssLessons, fetchSeriesLessons } from './engine/lessons.js'
import {
  libraryBook,
  libraryBooks,
  libraryHadith,
  libraryInfo,
  librarySearch,
  tafsirAyah,
  tafsirSearch,
  tafsirSura
} from './engine/library.js'
import * as playlists from './engine/playlists.js'
import { DownloadQueue } from './engine/queue.js'
import { downloadSura, planFor, type ReciterEntry } from './engine/recite.js'
import { normalizeSettings, readJson, writeJson } from './engine/store.js'
import { findCachedMedia, resolveWithCookies } from './engine/stream.js'
import { getSeriesThumbUrl, getThumbUrl, rememberSeriesVideoId } from './engine/thumbs.js'
import { toolTrust } from './engine/tool-integrity.js'
import { checkUpdatesNow, initUpdates, installUpdate, stopUpdates, updateState } from './engine/updates.js'
import * as wirdLog from './engine/wird.js'
import { listPlaylistInfo, resolveFfmpeg, resolveYtDlp } from './engine/ytdlp.js'
import { searchProseChapters } from '../shared/library-core.js'
import { IBTIHAL_SOURCES } from '../shared/ibtihalat.js'
import { LIVE_RADIO_CHANNELS, RADIO_STATIONS } from '../shared/radio.js'

const quranData = quranRaw as unknown as QuranDataset
const APP_NAME = 'سبيل'
const LESSON_CACHE_MS = 30 * 60 * 1000
const SERIES_CACHE_MS = 24 * 60 * 60 * 1000
const YT_PARTITION = 'persist:sabil-yt'

let window: BrowserWindow | null = null

const userData = () => app.getPath('userData')
const toolsDir = (): string => path.join(userData(), 'bin')
const thumbsDir = (): string => path.join(userData(), 'thumbs')
const seriesCacheDir = (): string => path.join(userData(), 'series-cache')
const listenCacheDir = (): string => path.join(userData(), 'listen')
const settingsFile = (): string => path.join(userData(), 'settings.json')
/** تكبير الواجهة بيتحفظ لوحده عشان ما نلمسش شكل الـSettings المشترك. */
const zoomFile = (): string => path.join(userData(), 'zoom.json')
const channelsFile = (): string => path.join(userData(), 'channels.json')
const lessonsCacheFile = (): string => path.join(userData(), 'lessons-cache.json')
const lessonsSeenFile = (): string => path.join(userData(), 'lessons-seen.json')
const playlistsFile = (): string => path.join(userData(), 'playlists.json')
const khatmaFile = (): string => path.join(userData(), 'khatma.json')
const wirdLogFile = (): string => path.join(userData(), 'wird-log.json')
const positionsFile = (): string => path.join(userData(), 'playback.json')
const mushafFile = (): string => path.join(userData(), 'mushaf.json')
const reflectionsFile = (): string => path.join(userData(), 'reflections.json')
const downloadsFile = (): string => path.join(userData(), 'downloads.json')
const bundledDir = (): string | null => (app.isPackaged ? path.join(process.resourcesPath, 'bin') : null)

/** The shipped library folder (Bukhari, Muslim, Muyassar, Saadi, Ibn Kathir). */
const libraryDir = (): string => {
  if (app.isPackaged) return path.join(process.resourcesPath, 'library')
  const fromApp = path.join(app.getAppPath(), 'build', 'library')
  if (fs.existsSync(fromApp)) return fromApp
  return path.resolve(__dirname, '../../build/library')
}

const ZOOM_MIN = 0.8
const ZOOM_MAX = 2
const ZOOM_STEP = 0.1

function readZoom(): number {
  try {
    const raw = JSON.parse(fs.readFileSync(zoomFile(), 'utf8')) as { factor?: number }
    const factor = Number(raw?.factor)
    if (!Number.isFinite(factor)) return 1
    return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, factor))
  } catch {
    return 1
  }
}

function writeZoom(factor: number): void {
  try {
    fs.mkdirSync(path.dirname(zoomFile()), { recursive: true })
    fs.writeFileSync(zoomFile(), JSON.stringify({ factor }), 'utf8')
  } catch {
    /* التخزين مش متاح: التكبير بيفضل للجلسة دي بس */
  }
}

function defaultDownloadDir(): string {
  return path.join(app.getPath('documents'), 'Sabil')
}

function applyTheme(next: Settings): void {
  const forced = process.env['SABIL_THEME']
  const theme = forced === 'dark' || forced === 'cream' ? forced : next.theme
  nativeTheme.themeSource = theme === 'dark' ? 'dark' : theme === 'system' ? 'system' : 'light'
}

function settings(): Settings {
  return normalizeSettings(readJson<Partial<Settings>>(settingsFile(), {}), defaultDownloadDir())
}

function saveSettings(patch: Partial<Settings>): Settings {
  const next = normalizeSettings({ ...settings(), ...patch }, defaultDownloadDir())
  const res = writeJson(settingsFile(), next)
  if (!res.ok) throw new Error(bi('مقدرناش نحفظ الإعدادات على الجهاز.', res.error ?? 'write failed'))
  return next
}

/* --------------------------------------------------------------- channels */

function channels(): Channel[] {
  const mine = readJson<Channel[]>(channelsFile(), [])
  return mergeChannels(channelSeed.channels as SeedChannel[], mine)
}

function saveChannel(channel: Channel): Channel[] {
  const mine = readJson<Channel[]>(channelsFile(), [])
  const next = [...mine.filter((entry) => entry.id !== channel.id), { ...channel, userAdded: true }]
  const res = writeJson(channelsFile(), next)
  if (!res.ok) throw new Error(bi('مقدرناش نحفظ القناة على الجهاز.', res.error ?? 'write failed'))
  return channels()
}

function removeChannel(id: string): Channel[] {
  const next = readJson<Channel[]>(channelsFile(), []).filter((channel) => channel.id !== id)
  writeJson(channelsFile(), next)
  return channels()
}

/* ---------------------------------------------------------------- lessons */

interface CacheEntry {
  fetchedAt: number
  lessons: ChannelLessons['lessons']
  version?: number
  /** What the source says the whole list holds, and whether more is unread. */
  total?: number | null
  hasMore?: boolean
}

interface LessonsRequest {
  force?: boolean
  /** Read the next page and append it to what is already cached. */
  more?: boolean
}

async function lessonsFor(channelId: string, request: LessonsRequest = {}): Promise<ChannelLessons> {
  const channel =
    channels().find((entry) => entry.id === channelId) ??
    findSeriesSource(seriesData.series as unknown as import('../shared/types.js').SeriesEntry[], channelId)
  const empty = (error: string, cached?: CacheEntry): ChannelLessons => ({
    channelId,
    lessons: cached?.lessons ?? [],
    total: cached?.total ?? null,
    hasMore: cached?.hasMore ?? false,
    fetchedAt: cached?.fetchedAt ?? null,
    error
  })
  if (!channel) return empty('القناة دي مش موجودة في القايمة.')
  if (!channel.url) return empty('القناة دي لسه بتتحقق، ومعلهاش رابط لسه.')

  const archiveId = extractArchiveId(channel.url)
  if (archiveId) {
    try {
      const res = await archiveLessonsFor(archiveId, 200, request.force === true)
      return {
        channelId,
        lessons: res.lessons,
        total: res.lessons.length,
        hasMore: false,
        fetchedAt: Date.now(),
        error: null
      }
    } catch (err) {
      return empty(err instanceof Error ? err.message : String(err))
    }
  }

  const cache = readJson<Record<string, CacheEntry>>(lessonsCacheFile(), {})
  const cached = cache[channelId]
  const fresh = cached && (cached.version ?? 0) === LESSONS_CACHE_VERSION
  const more = request.more === true
  if (!request.force && !more && fresh && Date.now() - cached.fetchedAt < LESSON_CACHE_MS) {
    return {
      channelId,
      lessons: cached.lessons,
      total: cached.total ?? null,
      hasMore: cached.hasMore ?? false,
      fetchedAt: cached.fetchedAt,
      error: null
    }
  }

  const current = settings()
  const tool = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })

  try {
    // «حمّل المزيد» reads the next page from where the cached list stops.
    const start = more ? (cached?.lessons.length ?? 0) + 1 : 1
    const page = await fetchChannelLessons(channel, {
      tool,
      cookiesFromBrowser: current.cookiesFromBrowser,
      start,
      count: LESSONS_PAGE_SIZE,
      includeShorts: current.showShorts
    })
    const merged = more ? [...(cached?.lessons ?? []), ...page.lessons] : page.lessons
    const seen = new Set<string>()
    const lessons = merged.filter((lesson) => (seen.has(lesson.videoId) ? false : (seen.add(lesson.videoId), true)))
    cache[channelId] = {
      fetchedAt: Date.now(),
      lessons,
      version: LESSONS_CACHE_VERSION,
      total: page.total,
      hasMore: page.hasMore
    }
    writeJson(lessonsCacheFile(), cache)
    return { channelId, lessons, total: page.total, hasMore: page.hasMore, fetchedAt: cache[channelId].fetchedAt, error: null }
  } catch (err) {
    return empty(err instanceof Error ? err.message : String(err), cached)
  }
}

async function seriesLessonsFor(playlistId: string, limit = 80, force = false): Promise<{ lessons: Lesson[]; cached: boolean; error: string | null }> {
  if (!/^[\w-]{10,}$/.test(String(playlistId))) {
    throw new Error(bi('معرّف السلسلة مش صح.', 'bad playlist id'))
  }
  const cacheFile = path.join(seriesCacheDir(), `${playlistId}.json`)
  const cached = readJson<{ fetchedAt?: number; lessons?: Lesson[] }>(cacheFile, {})
  const hasCached = Array.isArray(cached.lessons) && cached.lessons.length > 0
  if (!force && hasCached && cached.fetchedAt && Date.now() - cached.fetchedAt < SERIES_CACHE_MS) {
    return { lessons: cached.lessons!, cached: true, error: null }
  }

  const current = settings()
  const tool = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
  try {
    const lessons = await fetchSeriesLessons(playlistId, {
      tool,
      cookiesFromBrowser: current.cookiesFromBrowser,
      limit
    })
    if (lessons.length > 0) {
      writeJson(cacheFile, { fetchedAt: Date.now(), lessons })
      rememberSeriesVideoId(thumbsDir(), playlistId, lessons[0].videoId)
    }
    return { lessons, cached: false, error: null }
  } catch (err) {
    if (hasCached) {
      return { lessons: cached.lessons!, cached: true, error: null }
    }
    throw err
  }
}

async function rssLessonsFor(rssUrl: string, limit = 120, force = false): Promise<{ lessons: Lesson[]; cached: boolean; error: string | null }> {
  let cleanUrl: URL
  try {
    cleanUrl = new URL(rssUrl)
  } catch {
    throw new Error(bi('رابط البودكاست مش سليم.', 'bad rss url'))
  }
  if (cleanUrl.protocol !== 'https:' && cleanUrl.protocol !== 'http:') {
    throw new Error(bi('رابط البودكاست مش سليم.', 'bad rss protocol'))
  }
  let hash = 2166136261
  for (let i = 0; i < cleanUrl.href.length; i++) {
    hash = Math.imul(hash ^ cleanUrl.href.charCodeAt(i), 16777619) >>> 0
  }
  const cacheFile = path.join(seriesCacheDir(), `rss-${hash.toString(36)}.json`)
  const cached = readJson<{ fetchedAt?: number; lessons?: Lesson[] }>(cacheFile, {})
  const hasCached = Array.isArray(cached.lessons) && cached.lessons.length > 0
  if (!force && hasCached && cached.fetchedAt && Date.now() - cached.fetchedAt < SERIES_CACHE_MS) {
    return { lessons: cached.lessons!, cached: true, error: null }
  }
  try {
    const lessons = await fetchRssLessons(cleanUrl.href, limit)
    if (lessons.length > 0) {
      writeJson(cacheFile, { fetchedAt: Date.now(), lessons })
    }
    return { lessons, cached: false, error: null }
  } catch (err) {
    if (hasCached) return { lessons: cached.lessons!, cached: true, error: null }
    throw err
  }
}

async function archiveLessonsFor(
  archiveId: string,
  limit = 200,
  force = false
): Promise<{ lessons: Lesson[]; cached: boolean; error: string | null }> {
  const cleanId = String(archiveId ?? '').trim()
  if (!/^[A-Za-z0-9._-]{2,}$/.test(cleanId)) {
    throw new Error(bi('معرّف الدورة الصوتية مش سليم.', 'bad archive id'))
  }
  const cacheFile = path.join(seriesCacheDir(), `archive-${cleanId}.json`)
  const cached = readJson<{ fetchedAt?: number; lessons?: Lesson[] }>(cacheFile, {})
  const hasCached = Array.isArray(cached.lessons) && cached.lessons.length > 0
  if (!force && hasCached && cached.fetchedAt && Date.now() - cached.fetchedAt < SERIES_CACHE_MS) {
    return { lessons: cached.lessons!, cached: true, error: null }
  }
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 20_000)
    const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(cleanId)}`, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Sabil/1.0' }
    })
    clearTimeout(timer)
    if (!res.ok) throw new Error(bi('مقدرناش نفتح أرشيف الدورة دلوقتي.', `archive HTTP ${res.status}`))
    const json = await res.json()
    const lessons = parseArchiveAudioMetadata(cleanId, json, limit)
    if (lessons.length > 0) {
      writeJson(cacheFile, { fetchedAt: Date.now(), lessons })
    }
    return { lessons, cached: false, error: null }
  } catch (err) {
    if (hasCached) return { lessons: cached.lessons!, cached: true, error: null }
    throw err instanceof Error
      ? err
      : new Error(bi('مفيش اتصال بـ Archive.org دلوقتي. جرّب تاني.', String(err)))
  }
}

/* ------------------------------------------------------------------ tools */

/**
 * The YouTube download/cookies helper, installed on demand when needed.
 * Only one install runs at a time so concurrent calls share the same work.
 */
let engineInstall: Promise<unknown> | null = null

async function ensureEngine(): Promise<boolean> {
  const current = settings()
  const found = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
  if (found) return true
  if (!engineInstall) {
    engineInstall = installYtDlpNewest(toolsDir(), () => {}).finally(() => {
      engineInstall = null
    })
  }
  try {
    await engineInstall
  } catch {
    return false
  }
  const after = await resolveYtDlp({ configuredPath: settings().ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
  return Boolean(after)
}

async function toolState(): Promise<ToolState> {
  const current = settings()
  const tool = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
  const ffmpeg = await resolveFfmpeg(current.ffmpegPath, toolsDir(), bundledDir())
  const fileName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
  return {
    ytdlp: {
      available: Boolean(tool),
      path: tool?.path ?? null,
      version: tool?.version ?? null,
      how: tool?.how ? (splitBi(tool.how)?.ar ?? tool.how) : null,
      trust: await toolTrust(toolsDir(), fileName)
    },
    ffmpeg: { available: Boolean(ffmpeg), path: ffmpeg }
  }
}

/* ------------------------------------------------------------------ wird */

const wirdContent = {
  verses: wirdData.verses as WirdItem[],
  adhkar: wirdData.adhkar as WirdItem[],
  duas: wirdData.duas as WirdItem[]
}
const duaCategories = duasData.categories as DuaCategory[]

function wirdToday(): WirdDay {
  // ورد اليوم بيتقلب على نص ليل المدينة، زي سجل الورد بالظبط.
  return wirdFor(wirdContent, cityWallDate(new Date(), cityTimeZoneFor(settings())))
}

/* ----------------------------------------------------------------- queue */

let queue: DownloadQueue

/* ------------------------------------------------------------------- ipc */

function appVersion(): string {
  const reported = app.getVersion()
  if (app.isPackaged || reported !== process.versions.electron) return reported
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8')) as { version?: string }
    if (pkg.version) return pkg.version
  } catch {
    // fallback
  }
  return reported
}

async function appState(): Promise<AppState> {
  return {
    settings: settings(),
    tools: await toolState(),
    channels: channels(),
    version: appVersion(),
    platform: process.platform
  }
}

function registerIpc(): void {
  queue = new DownloadQueue({
    toolsDir: toolsDir(),
    bundledDir: bundledDir(),
    stateFile: downloadsFile(),
    settings,
    emit: (jobs: DownloadJob[]) => window?.webContents.send('sabil:jobs', jobs)
  })

  /**
   * فتح رابط مصدر في المتصفح، للمصادر المسموح بها بس.
   * التطبيق بيمنع التنقل الخارجي جوه النافذة، فالروابط دي بتفتح بره.
   */
  ipcMain.handle('sabil:open-external', async (_event, url: string) => {
    try {
      const parsed = new URL(String(url))
      const allowed = ['way2quran.com', 'www.way2quran.com']
      if (parsed.protocol !== 'https:' || !allowed.includes(parsed.hostname)) return false
      await shell.openExternal(parsed.toString())
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle('sabil:state', () => appState())
  ipcMain.handle('sabil:wird', () => wirdToday())
  ipcMain.handle('sabil:duas', () => duaCategories)
  ipcMain.handle('sabil:adhkar', () => (adhkarData.categories ?? []) as AdhkarCategory[])

  // المكتبة والتفسير (offline Bukhari, Muslim, Muyassar, Saadi, Ibn Kathir)
  ipcMain.handle('sabil:library-info', (_event, bookId?: HadithBookId) => libraryInfo(libraryDir(), bookId ?? 'bukhari'))
  ipcMain.handle('sabil:library-books', (_event, bookId?: HadithBookId) => libraryBooks(libraryDir(), bookId ?? 'bukhari'))
  ipcMain.handle('sabil:library-search', (_event, query: string, bookId?: HadithBookId) =>
    librarySearch(libraryDir(), query, bookId ?? 'bukhari')
  )
  ipcMain.handle('sabil:library-hadith', (_event, n: number, bookId?: HadithBookId) =>
    libraryHadith(libraryDir(), n, bookId ?? 'bukhari')
  )
  ipcMain.handle('sabil:library-book', (_event, book: number, bookId?: HadithBookId) =>
    libraryBook(libraryDir(), book, bookId ?? 'bukhari')
  )
  /**
   * قصص الأنبياء: a prose book from Arabic Wikisource (CC BY-SA 4.0).
   *
   * Chapters are keyed by their own index, because the titles repeat in the
   * source. The text is unvocalised and nothing is added to it.
   */
  ipcMain.handle('sabil:prose-info', () => {
    const { chapters: _chapters, ...info } = qisasRaw as unknown as Record<string, unknown> & { chapters: unknown[] }
    return info
  })
  ipcMain.handle('sabil:prose-chapters', () =>
    (qisasRaw as unknown as { chapters: Array<{ index: number; volume: string; title: string; paragraphs: string[] }> }).chapters.map(
      (chapter) => ({ index: chapter.index, volume: chapter.volume, title: chapter.title, paragraphs: 0 })
    )
  )
  ipcMain.handle('sabil:prose-chapter', (_event, index: number) => {
    const chapters = (qisasRaw as unknown as { chapters: Array<{ index: number; volume: string; title: string; paragraphs: string[] }> }).chapters
    return chapters.find((chapter) => chapter.index === index) ?? null
  })
  ipcMain.handle('sabil:prose-search', (_event, query: string) =>
    searchProseChapters(
      (qisasRaw as unknown as { chapters: Array<{ index: number; title: string; paragraphs: string[] }> }).chapters,
      query
    )
  )

  /**
   * One ibtihal source channel, listed at runtime.
   *
   * Nothing is typed in by hand: the channel is read through the same lister
   * the lessons use, and a page that mixes forms is filtered to ابتهال uploads.
   */
  /**
   * Is this channel live right now?
   *
   * The /live tab is asked first; some channels answer there late, so the
   * /streams tab is the fallback before we tell him it is not broadcasting.
   */
  /**
   * Is a stream URL alive right now?
   *
   * A short GET with a range header, so nothing is downloaded: a live stream
   * answers with audio bytes, a dead one errors or answers html.
   */
  ipcMain.handle('sabil:radio-status', async () => {
    const results: Record<string, boolean> = {}
    await Promise.all(
      RADIO_STATIONS.map(async (station) => {
        try {
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 6000)
          const response = await fetch(station.url, {
            method: 'GET',
            headers: { Range: 'bytes=0-1024', 'User-Agent': 'Sabil/1.0' },
            signal: controller.signal,
            redirect: 'follow'
          })
          clearTimeout(timer)
          const type = response.headers.get('content-type') ?? ''
          results[station.id] = response.ok && (/audio|mpegurl|octet-stream/i.test(type) || type === '')
          await response.body?.cancel?.()
        } catch {
          results[station.id] = false
        }
      })
    )
    return { status: results }
  })

  ipcMain.handle('sabil:radio-live', async (_event, channelId: string) => {
    const channel = LIVE_RADIO_CHANNELS.find((entry) => entry.id === channelId)
    if (!channel) throw new Error(bi('القناة دي مش موجودة.', 'unknown channel'))
    const ready = await ensureEngine()
    const current = settings()
    const tool = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
    if (!tool || !ready) {
      throw new Error(bi('محرّك التحميل لسه بيتجهّز على الجهاز. استنى شوية وجرّب تاني.', 'engine missing'))
    }
    const attempts = [`https://www.youtube.com/${channel.handle}/live`, `https://www.youtube.com/${channel.handle}/streams`]
    for (const url of attempts) {
      try {
        const summary = await listPlaylistInfo(url, {
          tool,
          cookiesFromBrowser: current.cookiesFromBrowser ?? null,
          previewLimit: 1
        })
        const first = summary.entries.find((entry) => entry.id && entry.title !== entry.id)
        if (first?.id) {
          return { videoId: first.id, title: first.title, channel: channel.name }
        }
      } catch {
        // try the next tab
      }
    }
    throw new Error(bi('القناة دي مش بتبثّ دلوقتي. جرّب تاني بعد شوية.', 'not live right now'))
  })

  ipcMain.handle('sabil:ibtihal-source', async (_event, sourceId: string) => {
    const source = IBTIHAL_SOURCES.find((entry) => entry.id === sourceId)
    if (!source) throw new Error(bi('المصدر ده مش موجود.', 'unknown source'))
    const ready = await ensureEngine()
    const current = settings()
    const tool = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
    if (!tool || !ready) {
      throw new Error(bi('محرّك التحميل لسه بيتجهّز على الجهاز. استنى شوية وجرّب تاني.', 'engine missing'))
    }
    const summary = await listPlaylistInfo(`https://www.youtube.com/${source.handle}/videos`, {
      tool,
      cookiesFromBrowser: current.cookiesFromBrowser ?? null,
      previewLimit: 80
    })
    return summary.entries
      .filter((entry) => entry.id && entry.title !== entry.id)
      .filter((entry) => (source.only ? source.only.test(entry.title) : true))
      .map((entry) => ({
        videoId: entry.id,
        title: entry.title,
        durationSeconds: entry.durationSeconds
      }))
  })

  ipcMain.handle('sabil:tafsir-ayah', (_event, bookId: TafsirBookId, sura: number, aya: number) =>
    tafsirAyah(libraryDir(), bookId, sura, aya)
  )
  ipcMain.handle('sabil:tafsir-sura', (_event, bookId: TafsirBookId, sura: number) =>
    tafsirSura(libraryDir(), bookId, sura)
  )
  ipcMain.handle('sabil:tafsir-search', (_event, bookId: TafsirBookId, query: string) =>
    tafsirSearch(libraryDir(), bookId, query)
  )

  // تدبّراتي (personal Ayah reflections stored locally)
  ipcMain.handle('sabil:reflections', (): Reflection[] => {
    const list = readJson<Reflection[]>(reflectionsFile(), [])
    return Array.isArray(list) ? list.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)) : []
  })
  ipcMain.handle('sabil:reflection-save', (_event, entry: Reflection): Reflection[] => {
    const list = readJson<Reflection[]>(reflectionsFile(), [])
    const next = Array.isArray(list) ? list.filter((item) => item.key !== entry.key) : []
    if (entry.note.trim()) {
      next.unshift({ ...entry, note: entry.note.trim(), updatedAt: Date.now() })
    }
    writeJson(reflectionsFile(), next)
    return next
  })
  ipcMain.handle('sabil:reflection-delete', (_event, key: string): Reflection[] => {
    const list = readJson<Reflection[]>(reflectionsFile(), [])
    const next = Array.isArray(list) ? list.filter((item) => item.key !== key) : []
    writeJson(reflectionsFile(), next)
    return next
  })

  // النسخة الاحتياطية المحلية (ملف واحد أوفلاين بدون سيرفر)
  ipcMain.handle('sabil:backup-export', async (_event, local?: Record<string, unknown>) => {
    const payload = buildBackupPayload({
      settings: settings() as unknown as Record<string, unknown>,
      channels: readJson<Channel[]>(channelsFile(), []),
      khatmas: readJson(khatmaFile(), { khatmas: [] }),
      playlists: readJson(playlistsFile(), { version: 1, playlists: [], favorites: [] }),
      mushaf: readJson(mushafFile(), {}),
      wirdLog: readJson(wirdLogFile(), { days: {} }),
      reflections: readJson<Reflection[]>(reflectionsFile(), []),
      positions: readJson<PlaybackPosition[]>(positionsFile(), []),
      // اللي محفوظ في الواجهة (سجل العبادة، النشاط، الأذكار، التسبيح) — من غيره
      // النسخة مش كاملة، وإعادة الضبط مش هتكون قابلة للرجوع.
      ...(local && typeof local === 'object' ? { local } : {})
    })
    const stamp = dateKey()
    const picked = await dialog.showSaveDialog({
      title: 'حفظ نسخة احتياطية من سبيل',
      defaultPath: path.join(app.getPath('documents'), `sabil-backup-${stamp}.json`),
      filters: [{ name: 'ملف نسخة سبيل', extensions: ['json'] }]
    })
    if (picked.canceled || !picked.filePath) return { ok: false, canceled: true }
    try {
      fs.writeFileSync(picked.filePath, JSON.stringify(payload, null, 2), 'utf8')
      return { ok: true, path: picked.filePath }
    } catch (err) {
      return { ok: false, error: bi('مقدرناش نحفظ ملف النسخة الاحتياطية.', String(err)) }
    }
  })

  ipcMain.handle('sabil:backup-import', async () => {
    const picked = await dialog.showOpenDialog({
      title: 'استعادة نسخة احتياطية من سبيل',
      properties: ['openFile'],
      filters: [{ name: 'ملف نسخة سبيل', extensions: ['json'] }]
    })
    if (picked.canceled || !picked.filePaths[0]) return { ok: false, canceled: true }
    try {
      const text = fs.readFileSync(picked.filePaths[0], 'utf8')
      const parsed = parseBackupJson(text)
      if (!parsed.ok) return { ok: false, error: parsed.error }
      const d = parsed.backup.data
      if (d.settings && typeof d.settings === 'object') {
        saveSettings(d.settings as Partial<Settings>)
      }
      if (Array.isArray(d.channels)) writeJson(channelsFile(), d.channels)
      if (d.khatmas && typeof d.khatmas === 'object') writeJson(khatmaFile(), d.khatmas)
      if (d.playlists && typeof d.playlists === 'object') writeJson(playlistsFile(), d.playlists)
      if (d.mushaf && typeof d.mushaf === 'object') writeJson(mushafFile(), d.mushaf)
      if (d.wirdLog && typeof d.wirdLog === 'object') writeJson(wirdLogFile(), d.wirdLog)
      if (Array.isArray(d.reflections)) writeJson(reflectionsFile(), d.reflections)
      if (Array.isArray(d.positions)) writeJson(positionsFile(), d.positions)
      const local = (d as { local?: Record<string, unknown> }).local
      return { ok: true, local: local && typeof local === 'object' ? local : null }
    } catch (err) {
      return { ok: false, error: bi('مقدرناش نقرا ملف النسخة الاحتياطية.', String(err)) }
    }
  })

  /* ------------------------------------------------------- إعادة الضبط */

  // الأعداد اللي المستخدم بيشوفها قبل ما يمسح — من الملفات نفسها مش من تقدير.
  ipcMain.handle('sabil:reset-inventory', () => {
    const mushafState = readJson<{
      lastPage?: number
      bookmarks?: number[]
      verseMarks?: Array<{ sura: number; aya: number; page: number }>
    }>(mushafFile(), {})
    const khatmaState = readJson<{ khatmas?: unknown[] }>(khatmaFile(), { khatmas: [] })
    const playlistState = readJson<{ playlists?: unknown[]; favorites?: unknown[] }>(playlistsFile(), {})
    const wirdState = readJson<{ days?: Record<string, string[]> }>(wirdLogFile(), { days: {} })
    const positions = readJson<unknown[]>(positionsFile(), [])
    const reflections = readJson<unknown[]>(reflectionsFile(), [])
    const channelsList = readJson<unknown[]>(channelsFile(), [])
    const downloads = readJson<{ jobs?: unknown[] }>(downloadsFile(), { jobs: [] })
    return {
      bookmarks: mushafState.bookmarks?.length ?? 0,
      verseMarks: mushafState.verseMarks?.length ?? 0,
      khatmas: khatmaState.khatmas?.length ?? 0,
      playlists: playlistState.playlists?.length ?? 0,
      favorites: playlistState.favorites?.length ?? 0,
      wirdDays: Object.values(wirdState.days ?? {}).filter((items) => Array.isArray(items) && items.length > 0).length,
      positions: Array.isArray(positions) ? positions.length : 0,
      reflections: Array.isArray(reflections) ? reflections.length : 0,
      channels: Array.isArray(channelsList) ? channelsList.length : 0,
      downloads: Array.isArray(downloads.jobs) ? downloads.jobs.length : 0
    }
  })

  // scope = 'settings' بترجّع الإعدادات بس. scope = 'all' بتمسح السجل والبيانات كلها.
  ipcMain.handle('sabil:reset', (_event, scope: 'settings' | 'all') => {
    try {
      if (scope === 'settings') {
        writeJson(settingsFile(), normalizeSettings({}, defaultDownloadDir()))
        return { ok: true }
      }
      // الملفات اللي بتمسح. المنطق: أي حاجة بيسجّلها المستخدم، مش الملفات اللي
      // التطبيق بيبنيها من الشبكة (الدروس، الصور المصغّرة، الكاش).
      const targets = [
        settingsFile(),
        mushafFile(),
        khatmaFile(),
        wirdLogFile(),
        positionsFile(),
        reflectionsFile(),
        playlistsFile(),
        channelsFile(),
        lessonsSeenFile(),
        // تكبير الواجهة إعداد بيسجّله المستخدم، فـ«الإعدادات ترجع زي أول مرة» بتشيله كمان.
        zoomFile()
      ]
      for (const file of targets) {
        try {
          if (fs.existsSync(file)) fs.rmSync(file, { force: true })
        } catch {
          // ملف مقفول أو مش موجود — بنكمل الباقي
        }
      }
      // الكاشات اللي مش بيانات مستخدم بنفضّيها كمان عشان الإعدادات ترجع لأصلها
      for (const dir of [thumbsDir(), seriesCacheDir(), listenCacheDir()]) {
        try {
          if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true })
        } catch {
          // ignore
        }
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: bi('مقدرناش نرجّع الإعدادات.', String(err)) }
    }
  })

  ipcMain.handle('sabil:channels', () => channels())
  ipcMain.handle('sabil:channel-add', async (_event, input: string) => {
    const current = settings()
    const tool = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
    const channel = await describeChannel(input, tool, current.cookiesFromBrowser)
    return saveChannel(channel)
  })
  ipcMain.handle('sabil:channel-remove', (_event, id: string) => removeChannel(id))
  ipcMain.handle('sabil:lessons', (_event, channelId: string, request?: LessonsRequest) => lessonsFor(channelId, request ?? {}))

  ipcMain.handle('sabil:series-lessons', async (_event, playlistId: string, limit?: number, force?: boolean) => {
    const res = await seriesLessonsFor(playlistId, Math.max(1, Math.min(120, limit ?? 80)), force === true)
    return res.lessons
  })

  ipcMain.handle('sabil:rss-lessons', async (_event, rssUrl: string, limit?: number, force?: boolean) => {
    const res = await rssLessonsFor(rssUrl, Math.max(1, Math.min(200, limit ?? 120)), force === true)
    return res.lessons
  })

  ipcMain.handle('sabil:archive-lessons', async (_event, archiveId: string, limit?: number, force?: boolean) => {
    const res = await archiveLessonsFor(archiveId, Math.max(1, Math.min(250, limit ?? 200)), force === true)
    return res.lessons
  })

  /** What arrived on his channels since he last looked. */
  ipcMain.handle('sabil:new-lessons', () => {
    const cache = readJson<Record<string, { fetchedAt?: number; lessons?: Array<{ videoId: string; title: string; durationSeconds: number | null }> }>>(
      lessonsCacheFile(),
      {}
    )
    const seen = readJson<Record<string, string[]> | null>(lessonsSeenFile(), null)
    const names = new Map(channels().map((entry) => [entry.id, entry.name]))

    if (!seen) {
      const seed: Record<string, string[]> = {}
      for (const [channelId, entry] of Object.entries(cache ?? {})) {
        seed[channelId] = (entry.lessons ?? []).map((lesson) => lesson.videoId)
      }
      writeJson(lessonsSeenFile(), seed)
      return []
    }

    const out: Array<{ videoId: string; title: string; channel: string; durationSeconds: number | null; at: number | null }> = []
    for (const [channelId, entry] of Object.entries(cache ?? {})) {
      const known = new Set(seen[channelId] ?? [])
      for (const lesson of entry.lessons ?? []) {
        if (known.has(lesson.videoId)) continue
        out.push({
          videoId: lesson.videoId,
          title: lesson.title,
          channel: names.get(channelId) ?? '',
          durationSeconds: lesson.durationSeconds,
          at: entry.fetchedAt ?? null
        })
      }
    }
    return out
  })

  /** «شفتهم»: everything in the cache becomes the baseline from now on. */
  ipcMain.handle('sabil:new-lessons-seen', () => {
    const cache = readJson<Record<string, { lessons?: Array<{ videoId: string }> }>>(lessonsCacheFile(), {})
    const seen: Record<string, string[]> = {}
    for (const [channelId, entry] of Object.entries(cache ?? {})) {
      seen[channelId] = (entry.lessons ?? []).map((lesson) => lesson.videoId)
    }
    writeJson(lessonsSeenFile(), seen)
    return { ok: true }
  })

  // Thumbnails: cached on disk, served via file:///, offline afterwards.
  ipcMain.handle('sabil:thumb', (_event, videoId: string) => getThumbUrl(String(videoId ?? ''), thumbsDir()))
  ipcMain.handle('sabil:series-thumb', (_event, playlistId: string) =>
    getSeriesThumbUrl(String(playlistId ?? ''), thumbsDir(), seriesCacheDir())
  )

  // Downloads: persisted, licensed sources first, isolated YouTube adapter.
  ipcMain.handle('sabil:jobs', () => queue.list())
  ipcMain.handle('sabil:download-start', (_event, request: DownloadRequest) => queue.start(request))
  ipcMain.handle('sabil:download-stop', (_event, id: string) => queue.stop(id))
  ipcMain.handle('sabil:download-retry', (_event, id: string) => queue.retry(id))
  ipcMain.handle('sabil:download-remove', (_event, id: string) => queue.remove(id))
  ipcMain.handle('sabil:downloads-clear', () => queue.clearFinished())
  ipcMain.handle('sabil:reveal', (_event, id: string) => {
    const job = queue.list().find((item) => item.id === id)
    if (job?.filePath && fs.existsSync(job.filePath)) {
      shell.showItemInFolder(job.filePath)
      return { ok: true }
    }
    return { ok: false }
  })

  applyTheme(settings())

  ipcMain.handle('sabil:settings-update', async (_event, patch: Partial<Settings>) => {
    const next = saveSettings(patch)
    applyTheme(next)
    window?.webContents.send('sabil:tools', await toolState())
    return next
  })

  ipcMain.handle('sabil:reciters', () => reciterSeed)
  ipcMain.handle('sabil:series', () => seriesData)

  ipcMain.handle('sabil:lessons-index', () => {
    const cache = readJson<Record<string, { lessons?: Array<{ videoId: string; title: string; durationSeconds: number | null }> }>>(
      lessonsCacheFile(),
      {}
    )
    const names = new Map<string, string>()
    for (const entry of channels()) names.set(entry.id, entry.name)
    const out: Array<{ videoId: string; title: string; channel: string; durationSeconds: number | null }> = []
    for (const [channelId, value] of Object.entries(cache ?? {})) {
      for (const lesson of value?.lessons ?? []) {
        out.push({
          videoId: lesson.videoId,
          title: lesson.title,
          channel: names.get(channelId) ?? '',
          durationSeconds: lesson.durationSeconds
        })
      }
    }
    return out
  })

  ipcMain.handle('sabil:sura-pages', () => buildSuraPages(quranData))

  // Wird log: ALWAYS uses local calendar dateKey(), never UTC ISO date.
  ipcMain.handle('sabil:wird-log', () => {
    const data = wirdLog.logFor(wirdLogFile())
    return { days: data.days, streak: wirdLog.streak(data, dateKey(new Date(), cityTimeZoneFor(settings()))) }
  })
  ipcMain.handle('sabil:wird-toggle', (_event, day: string, item: string, done: boolean) => {
    const data = wirdLog.toggleItem(wirdLogFile(), day, item as wirdLog.WirdItemKey, done)
    return { days: data.days, streak: wirdLog.streak(data, dateKey(new Date(), cityTimeZoneFor(settings()))) }
  })

  // Khatma
  ipcMain.handle('sabil:khatmas', () => khatma.listKhatmas(khatmaFile()))
  ipcMain.handle('sabil:khatma-create', (_event, name: string, parts: number, names: string[]) =>
    khatma.createKhatma(khatmaFile(), name, parts, names ?? [])
  )
  ipcMain.handle('sabil:khatma-delete', (_event, id: string) => khatma.deleteKhatma(khatmaFile(), id))
  ipcMain.handle('sabil:khatma-page', (_event, khatmaId: string, partId: string, page: number, isRead: boolean) =>
    khatma.setPageRead(khatmaFile(), khatmaId, partId, page, isRead)
  )
  ipcMain.handle('sabil:khatma-code', (_event, khatmaId: string, partId: string) => {
    const entry = khatma.listKhatmas(khatmaFile()).find((item) => item.id === khatmaId)
    const part = entry?.parts.find((item) => item.id === partId)
    return entry && part ? khatma.encodePart(entry, part) : null
  })
  ipcMain.handle('sabil:khatma-apply', (_event, khatmaId: string, code: string) => {
    const decoded = khatma.decodePart(code)
    if (!decoded) return { error: 'الكود مش مفهوم. اتأكد إنه اتنسخ كامل.', khatmas: khatma.listKhatmas(khatmaFile()) }
    const data = khatma.applyPartProgress(khatmaFile(), khatmaId, decoded)
    return { error: null, khatmas: data.khatmas }
  })

  // Playlists + Favorites
  ipcMain.handle('sabil:playlists', () => playlists.listPlaylists(playlistsFile()))
  ipcMain.handle('sabil:favorites', () => playlists.listFavorites(playlistsFile()))
  ipcMain.handle('sabil:favorite-toggle', (_event, item: playlists.PlaylistItem) =>
    playlists.toggleFavorite(playlistsFile(), item)
  )
  ipcMain.handle('sabil:playlist-create', (_event, name: string) => playlists.createPlaylist(playlistsFile(), name))
  ipcMain.handle('sabil:playlist-rename', (_event, id: string, name: string) => playlists.renamePlaylist(playlistsFile(), id, name))
  ipcMain.handle('sabil:playlist-delete', (_event, id: string) => playlists.deletePlaylist(playlistsFile(), id))
  ipcMain.handle('sabil:playlist-add', (_event, id: string, item: playlists.PlaylistItem) =>
    playlists.addToPlaylist(playlistsFile(), id, item)
  )
  ipcMain.handle('sabil:playlist-remove', (_event, id: string, videoId: string) =>
    playlists.removeFromPlaylist(playlistsFile(), id, videoId)
  )
  ipcMain.handle('sabil:playlist-move', (_event, id: string, videoId: string, direction: -1 | 1) =>
    playlists.moveInPlaylist(playlistsFile(), id, videoId, direction)
  )
  ipcMain.handle('sabil:playlist-code', (_event, id: string) => {
    const list = playlists.listPlaylists(playlistsFile()).find((entry) => entry.id === id)
    return list ? playlists.encodePlaylist(list) : null
  })
  ipcMain.handle('sabil:playlist-import', (_event, code: string) => {
    const result = playlists.importPlaylist(playlistsFile(), code)
    return {
      imported: result.imported,
      skipped: result.skipped,
      error: result.error,
      playlists: playlists.listPlaylists(playlistsFile())
    }
  })

  // Recitation (licensed mp3quran.net)
  ipcMain.handle('sabil:recite-plan', (_event, editionId: string, sura: number, ayahCount: number) => {
    const reciter = (reciterSeed.reciters as ReciterEntry[]).find((entry) => entry.id === editionId)
    if (!reciter) throw new Error('قارئ غير معروف')
    return planFor(reciter, sura, ayahCount, userData())
  })
  ipcMain.handle('sabil:recite-download', async (_event, editionId: string, sura: number, ayahCount: number) => {
    const reciter = (reciterSeed.reciters as ReciterEntry[]).find((entry) => entry.id === editionId)
    if (!reciter) throw new Error('قارئ غير معروف')
    return downloadSura(reciter, sura, ayahCount, userData())
  })

  // Updates
  ipcMain.handle('sabil:update-state', () => updateState())
  ipcMain.handle('sabil:update-check', () => checkUpdatesNow())
  ipcMain.handle('sabil:update-install', () => installUpdate())

  // Mushaf (single-source shared logic, includes sura.start and Arabic-Indic juzLabel)
  ipcMain.handle('sabil:mushaf-meta', () => buildMushafMeta(quranData))
  ipcMain.handle('sabil:mushaf-page', (_event, pageNumber: number) => {
    const state = readJson<{ lastPage?: number; bookmarks?: number[] }>(mushafFile(), {})
    return buildMushafPage(quranData, pageNumber, state)
  })
  ipcMain.handle('sabil:mushaf-open', (_event, pageNumber: number) => {
    const state = readJson<{ lastPage?: number; bookmarks?: number[] }>(mushafFile(), {})
    writeJson(mushafFile(), {
      ...state,
      lastPage: Math.max(1, Math.min(604, Math.round(pageNumber))),
      lastPageAt: new Date().toISOString()
    })
    return { ok: true }
  })
  /**
   * Where he stopped reading, for the card on the home screen: the page and the
   * surah at the top of it. Null when nothing is saved, so a fresh install has
   * no card and no page he never opened is invented.
   */
  ipcMain.handle('sabil:mushaf-resume', () => {
    const state = readJson<{ lastPage?: number; lastPageAt?: string; bookmarks?: number[] }>(mushafFile(), {})
    const last = Number(state.lastPage)
    if (!Number.isFinite(last) || last < 1) return null
    const page = Math.max(1, Math.min(604, Math.round(last)))
    const data = buildMushafPage(quranData, page, state)
    const top = data.ayahs[0]
    const sura = top ? quranData.suras.find((entry) => entry.n === top.sura) : undefined
    return {
      page,
      sura: sura?.n ?? null,
      suraName: sura?.name ?? null,
      at: state.lastPageAt ?? null
    }
  })
  ipcMain.handle('sabil:mushaf-bookmark', (_event, pageNumber: number) => {
    const state = readJson<{ lastPage?: number; bookmarks?: number[] }>(mushafFile(), {})
    const list = new Set(state.bookmarks ?? [])
    if (list.has(pageNumber)) list.delete(pageNumber)
    else list.add(pageNumber)
    const bookmarks = [...list].sort((a, b) => a - b)
    writeJson(mushafFile(), { ...state, bookmarks })
    return { bookmarks }
  })
  /**
   * A mark on an ayah, not only on a page.
   *
   * Kept beside the page marks in the same file, keyed by sura and ayah, with
   * the page stored so the list can jump straight there.
   */
  ipcMain.handle('sabil:mushaf-verse-marks', () => {
    const state = readJson<{ verseMarks?: Array<{ sura: number; aya: number; page: number }> }>(mushafFile(), {})
    return { marks: state.verseMarks ?? [] }
  })
  ipcMain.handle('sabil:mushaf-verse-mark', (_event, sura: number, aya: number, pageNumber: number) => {
    const state = readJson<{ verseMarks?: Array<{ sura: number; aya: number; page: number }> }>(mushafFile(), {})
    const list = state.verseMarks ?? []
    const exists = list.some((mark) => mark.sura === sura && mark.aya === aya)
    const verseMarks = exists
      ? list.filter((mark) => !(mark.sura === sura && mark.aya === aya))
      : [...list, { sura, aya, page: pageNumber }]
    writeJson(mushafFile(), { ...state, verseMarks })
    return { marks: verseMarks }
  })

  ipcMain.handle('sabil:mushaf-search', (_event, query: string) => ({
    matches: searchMushaf(quranData, String(query ?? ''))
  }))

  // Playback positions (newest first, survives restarts)
  ipcMain.handle('sabil:positions', () => {
    const list = readJson<PlaybackPosition[]>(positionsFile(), [])
    if (!Array.isArray(list)) return []
    return list.filter((item) => item && item.videoId && item.seconds > 3).sort((a, b) => b.at - a.at)
  })
  ipcMain.handle('sabil:position-set', (_event, position: PlaybackPosition) => {
    const stored = readJson<PlaybackPosition[]>(positionsFile(), [])
    const list = (Array.isArray(stored) ? stored : []).filter((item) => item.videoId !== position.videoId)
    list.unshift(position)
    writeJson(positionsFile(), list.slice(0, 80))
    return { ok: true }
  })
  ipcMain.handle('sabil:position-clear', (_event, videoId: string) => {
    const stored = readJson<PlaybackPosition[]>(positionsFile(), [])
    const list = (Array.isArray(stored) ? stored : []).filter((item) => item.videoId !== videoId)
    writeJson(positionsFile(), list)
    return { ok: true }
  })

  // Offline-first local media lookup (NEVER requires yt-dlp or network!)
  ipcMain.handle('sabil:local-media', (_event, input: { videoId: string; localPath?: string | null; kind: 'audio' | 'video' }) => {
    if (input.localPath && fs.existsSync(input.localPath)) {
      return { url: pathToFileURL(input.localPath).href, local: true, kind: input.kind }
    }
    const downloaded = queue.findLocalFile(input.videoId)
    if (downloaded) {
      return { url: pathToFileURL(downloaded).href, local: true, kind: input.kind }
    }
    return findCachedMedia(listenCacheDir(), input.videoId, input.kind)
  })

  // In-app cookies-from-browser remedy when YouTube challenges an embed
  ipcMain.handle('sabil:stream-cookies', async (_event, input: { videoId: string; kind: 'audio' | 'video'; browser?: string | null }) => {
    const current = settings()
    const browser = input.browser ?? current.cookiesFromBrowser
    if (!browser) {
      throw new Error(bi('اختار المتصفح اللي مسجّل عليه الدخول على يوتيوب الأول.', 'no browser selected'))
    }
    await ensureEngine()
    const tool = await resolveYtDlp({ configuredPath: settings().ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
    if (!tool) {
      throw new Error(bi('استخدام كوكيز المتصفح محتاج تجهيز أداة التنزيل من الإعدادات، أو سجّل الدخول جوّه التطبيق.', 'engine missing'))
    }
    return resolveWithCookies({
      tool,
      videoId: input.videoId,
      kind: input.kind,
      cookiesFromBrowser: browser
    })
  })

  // Isolated in-app YouTube sign-in window sharing the player webview partition (never leaves the app)
  ipcMain.handle('sabil:youtube-signin', async () => {
    if (!window) return { ok: false }
    return new Promise<{ ok: boolean }>((resolve) => {
      const authWin = new BrowserWindow({
        parent: window!,
        modal: true,
        width: 520,
        height: 680,
        title: 'تسجيل الدخول ليوتيوب — سبيل',
        autoHideMenuBar: true,
        webPreferences: {
          partition: YT_PARTITION,
          contextIsolation: true,
          nodeIntegration: false
        }
      })
      authWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      authWin.on('closed', () => resolve({ ok: true }))
      void authWin.loadURL('https://accounts.google.com/ServiceLogin?service=youtube&hl=ar')
    })
  })

  // Helper binary management
  ipcMain.handle('sabil:choose-binary', async (_event, which: 'ytdlp' | 'ffmpeg') => {
    const exe = process.platform === 'win32' ? '.exe' : ''
    const result = await dialog.showOpenDialog(window!, {
      title: which === 'ytdlp' ? 'اختار أداة التنزيل' : 'اختار أداة الدمج',
      properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: which, extensions: [exe.replace('.', '')] }] : []
    })
    if (result.canceled || !result.filePaths[0]) return null
    saveSettings(which === 'ytdlp' ? { ytdlpPath: result.filePaths[0] } : { ffmpegPath: result.filePaths[0] })
    const state = await toolState()
    window?.webContents.send('sabil:tools', state)
    return state
  })

  ipcMain.handle('sabil:choose-folder', async () => {
    const result = await dialog.showOpenDialog(window!, { properties: ['openDirectory', 'createDirectory'] })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle('sabil:tools', () => toolState())
  ipcMain.handle('sabil:install-tool', async (_event, which: 'ytdlp' | 'ytdlp-newest' | 'ffmpeg') => {
    const progress = (received: number, total: number | null): void =>
      window?.webContents.send('sabil:tool-progress', { tool: which, received, total })
    if (which === 'ytdlp') await installYtDlp(toolsDir(), progress)
    else if (which === 'ytdlp-newest') await installYtDlpNewest(toolsDir(), progress)
    else await installFfmpeg(toolsDir(), progress)
    const state = await toolState()
    window?.webContents.send('sabil:tools', state)
    return state
  })

  ipcMain.handle('sabil:save-image', async (_event, dataUrl: string, suggestedName: string) => {
    const target = await dialog.showSaveDialog(window!, {
      defaultPath: path.join(app.getPath('pictures'), suggestedName),
      filters: [{ name: 'PNG', extensions: ['png'] }]
    })
    if (target.canceled || !target.filePath) return { ok: false, reason: 'canceled' }
    const base64 = String(dataUrl).replace(/^data:image\/png;base64,/, '')
    fs.writeFileSync(target.filePath, Buffer.from(base64, 'base64'))
    return { ok: true, path: target.filePath }
  })

  ipcMain.handle('sabil:notify', async (_event, title: string, body: string, silent = false) => {
    try {
      if (Notification.isSupported()) {
        const n = new Notification({
          title: String(title || 'سبيل'),
          body: String(body || ''),
          silent: Boolean(silent)
        })
        n.on('click', () => {
          if (window) {
            if (window.isMinimized()) window.restore()
            window.focus()
          }
        })
        n.show()
        return { ok: true }
      }
    } catch {
      // ignore
    }
    return { ok: false }
  })
}

/* ---------------------------------------------------------------- window */

function attachYouTubeReferrer(targetSession: Electron.Session): void {
  targetSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://www.youtube.com/*', 'https://www.youtube-nocookie.com/*'] },
    (details, callback) => {
      details.requestHeaders['Referer'] = 'https://sabil.app/'
      callback({ requestHeaders: details.requestHeaders })
    }
  )
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 940,
    minHeight: 640,
    show: false,
    title: APP_NAME,
    backgroundColor: '#14213D',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      backgroundThrottling: false
    }
  })

  window.once('ready-to-show', () => window?.show())

  /**
   * Back walks the app's own pages.
   *
   * The mouse side button (app-command) and Alt+Left both used to be left to
   * Chromium, which has no page to go back to and closes the window instead.
   * Both now ask the renderer to step back, and the renderer decides.
   */
  window.on('app-command', (event, command) => {
    if (command !== 'browser-backward') return
    event.preventDefault()
    window?.webContents.send('sabil:go-back')
  })
  // A test seam like SABIL_SHOT: send the back event once, after N ms.
  const backAfter = Number(process.env['SABIL_GOBACK_AFTER'] ?? 0)
  if (backAfter > 0) setTimeout(() => window?.webContents.send('sabil:go-back'), backAfter)

  /**
   * تكبير الواجهة: Ctrl + / - / 0.
   *
   * التطبيق كله px، وzoomFactor بيكبّر كل حاجة زي متصفح، فمفيش داعي نحوّل
   * مقياس الخطوط. صفحة المصحف بتعيد حساب مقاسها بعد التكبير (ResizeObserver
   * في QcfPage) فبتفضل جوّه الشاشة زي ما هي.
   */
  const applyZoom = (factor: number): void => {
    const clamped = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(factor * 10) / 10))
    window?.webContents.setZoomFactor(clamped)
    writeZoom(clamped)
  }
  window.webContents.on('did-finish-load', () => window?.webContents.setZoomFactor(readZoom()))

  window.webContents.on('before-input-event', (event, input) => {
    const zoomModifier = input.control || input.meta
    if (input.type === 'keyDown' && zoomModifier) {
      const key = input.key
      if (key === '=' || key === '+' || key === 'Add') {
        event.preventDefault()
        applyZoom(window!.webContents.getZoomFactor() + ZOOM_STEP)
        return
      }
      if (key === '-' || key === '_' || key === 'Subtract') {
        event.preventDefault()
        applyZoom(window!.webContents.getZoomFactor() - ZOOM_STEP)
        return
      }
      if (key === '0') {
        event.preventDefault()
        applyZoom(1)
        return
      }
    }
    const backKey = input.key === 'Left' || input.key === 'BrowserBack' || input.key === 'GoBack'
    if (input.type === 'keyDown' && (input.alt || input.meta) && backKey) {
      event.preventDefault()
      window?.webContents.send('sabil:go-back')
    }
  })

  const shotPath = process.env['SABIL_SHOT']
  const shotDelay = Number(process.env['SABIL_SHOT_DELAY'] ?? 2400)
  if (shotPath) {
    window.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void window?.webContents.capturePage().then((image) => {
          fs.writeFileSync(shotPath, image.toPNG())
          app.quit()
        })
      }, shotDelay)
    })
  }

  // Strictly block any popup or external navigation from the main window.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://') && !url.startsWith('devtools://') && !url.startsWith('http://localhost:')) {
      event.preventDefault()
    }
  })

  if (!process.env['SABIL_NO_UPDATES']) {
    initUpdates((next) => window?.webContents.send('sabil:update', next))
  }

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) void window.loadURL(devUrl)
  else void window.loadFile(path.join(__dirname, '../renderer/index.html'))
}

app.setName('Sabil')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
if (process.env['SABIL_USER_DATA']) app.setPath('userData', process.env['SABIL_USER_DATA'] as string)
if (process.env['SABIL_THEME'] === 'dark') nativeTheme.themeSource = 'dark'
if (process.env['SABIL_THEME'] === 'cream' || process.env['SABIL_THEME'] === 'light') nativeTheme.themeSource = 'light'

// Lock down every <webview> guest so YouTube embeds can never pop open a browser or navigate away.
app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() === 'webview') {
    contents.setBackgroundThrottling(false)
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event, url) => {
      if (!/^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\//i.test(url)) {
        event.preventDefault()
      }
    })
  }
})

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  attachYouTubeReferrer(session.defaultSession)
  attachYouTubeReferrer(session.fromPartition(YT_PARTITION))
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => stopUpdates())

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
