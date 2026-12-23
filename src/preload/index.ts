import { contextBridge, ipcRenderer } from 'electron'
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
  LibraryBook,
  LibraryHadith,
  LibraryInfo,
  LibrarySearchResult,
  PlaybackPosition,
  Reflection,
  SaveResult,
  Settings,
  StreamSource,
  TafsirAyahResult,
  TafsirBookId,
  TafsirSearchResult,
  ToolProgress,
  ToolState,
  WirdDay
} from '../shared/ipc.js'

const api = {
  initialTab: process.env['SABIL_TAB'] ?? null,
  autoPlay: process.env['SABIL_PLAY'] ?? null,
  localTest: process.env['SABIL_PLAY_LOCAL'] ?? null,
  startPage: process.env['SABIL_MUSHAF_PAGE'] ?? null,

  state: (): Promise<AppState> => ipcRenderer.invoke('sabil:state'),
  /** Opens an allow-listed source page in the user's browser. */
  openExternal: (url: string): Promise<boolean> => ipcRenderer.invoke('sabil:open-external', url),
  /** Back from the mouse side button or Alt+Left: the app steps back, never closes. */
  onGoBack: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('sabil:go-back', handler)
    return () => {
      ipcRenderer.removeListener('sabil:go-back', handler)
    }
  },
  wird: (): Promise<WirdDay> => ipcRenderer.invoke('sabil:wird'),
  duas: (): Promise<DuaCategory[]> => ipcRenderer.invoke('sabil:duas'),
  adhkar: (): Promise<AdhkarCategory[]> => ipcRenderer.invoke('sabil:adhkar'),

  libraryInfo: (bookId?: HadithBookId): Promise<LibraryInfo | null> =>
    ipcRenderer.invoke('sabil:library-info', bookId ?? 'bukhari'),
  libraryBooks: (bookId?: HadithBookId): Promise<LibraryBook[]> =>
    ipcRenderer.invoke('sabil:library-books', bookId ?? 'bukhari'),
  librarySearch: (query: string, bookId?: HadithBookId): Promise<LibrarySearchResult> =>
    ipcRenderer.invoke('sabil:library-search', query, bookId ?? 'bukhari'),
  libraryHadith: (n: number, bookId?: HadithBookId): Promise<LibraryHadith | null> =>
    ipcRenderer.invoke('sabil:library-hadith', n, bookId ?? 'bukhari'),
  libraryBook: (book: number, bookId?: HadithBookId): Promise<LibraryHadith[]> =>
    ipcRenderer.invoke('sabil:library-book', book, bookId ?? 'bukhari'),
  tafsirAyah: (bookId: TafsirBookId, sura: number, aya: number): Promise<TafsirAyahResult> =>
    ipcRenderer.invoke('sabil:tafsir-ayah', bookId, sura, aya),
  tafsirSura: (bookId: TafsirBookId, sura: number): Promise<{ ayahs: string[]; missing?: boolean }> =>
    ipcRenderer.invoke('sabil:tafsir-sura', bookId, sura),
  ibtihalSource: (sourceId: string): Promise<unknown> => ipcRenderer.invoke('sabil:ibtihal-source', sourceId),
  radioLive: (channelId: string): Promise<unknown> => ipcRenderer.invoke('sabil:radio-live', channelId),
  radioStatus: (): Promise<{ status: Record<string, boolean> }> => ipcRenderer.invoke('sabil:radio-status'),
  proseInfo: (): Promise<unknown> => ipcRenderer.invoke('sabil:prose-info'),
  proseChapters: (): Promise<unknown> => ipcRenderer.invoke('sabil:prose-chapters'),
  proseChapter: (index: number): Promise<unknown> => ipcRenderer.invoke('sabil:prose-chapter', index),
  proseSearch: (query: string): Promise<unknown> => ipcRenderer.invoke('sabil:prose-search', query),
  tafsirSearch: (bookId: TafsirBookId, query: string): Promise<TafsirSearchResult> =>
    ipcRenderer.invoke('sabil:tafsir-search', bookId, query),

  reflections: (): Promise<Reflection[]> => ipcRenderer.invoke('sabil:reflections'),
  reflectionSave: (entry: Reflection): Promise<Reflection[]> => ipcRenderer.invoke('sabil:reflection-save', entry),
  reflectionDelete: (key: string): Promise<Reflection[]> => ipcRenderer.invoke('sabil:reflection-delete', key),

  backupExport: (local?: Record<string, unknown>): Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }> =>
    ipcRenderer.invoke('sabil:backup-export', local),
  backupImport: (): Promise<{ ok: boolean; canceled?: boolean; error?: string; local?: Record<string, unknown> | null }> =>
    ipcRenderer.invoke('sabil:backup-import'),
  resetInventory: (): Promise<{
    bookmarks: number
    verseMarks: number
    khatmas: number
    playlists: number
    favorites: number
    wirdDays: number
    positions: number
    reflections: number
    channels: number
    downloads: number
  }> => ipcRenderer.invoke('sabil:reset-inventory'),
  resetAll: (scope: 'settings' | 'all'): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('sabil:reset', scope),

  channels: (): Promise<Channel[]> => ipcRenderer.invoke('sabil:channels'),
  addChannel: (input: string): Promise<Channel[]> => ipcRenderer.invoke('sabil:channel-add', input),
  removeChannel: (id: string): Promise<Channel[]> => ipcRenderer.invoke('sabil:channel-remove', id),
  lessons: (channelId: string, request?: boolean | { force?: boolean; more?: boolean }): Promise<ChannelLessons> =>
    ipcRenderer.invoke('sabil:lessons', channelId, typeof request === 'boolean' ? { force: request } : (request ?? {})),
  newLessons: (): Promise<Array<{ videoId: string; title: string; channel: string; durationSeconds: number | null; at: number | null }>> =>
    ipcRenderer.invoke('sabil:new-lessons'),
  newLessonsSeen: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('sabil:new-lessons-seen'),
  jobs: (): Promise<DownloadJob[]> => ipcRenderer.invoke('sabil:jobs'),
  startDownload: (request: DownloadRequest): Promise<DownloadJob> => ipcRenderer.invoke('sabil:download-start', request),
  stopDownload: (id: string) => ipcRenderer.invoke('sabil:download-stop', id),
  retryDownload: (id: string) => ipcRenderer.invoke('sabil:download-retry', id),
  removeDownload: (id: string) => ipcRenderer.invoke('sabil:download-remove', id),
  clearDownloads: () => ipcRenderer.invoke('sabil:downloads-clear'),
  reveal: (id: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('sabil:reveal', id),

  updateSettings: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke('sabil:settings-update', patch),
  chooseFolder: (): Promise<string | null> => ipcRenderer.invoke('sabil:choose-folder'),
  chooseBinary: (which: 'ytdlp' | 'ffmpeg'): Promise<ToolState | null> =>
    ipcRenderer.invoke('sabil:choose-binary', which),
  tools: (): Promise<ToolState> => ipcRenderer.invoke('sabil:tools'),

  reciters: () => ipcRenderer.invoke('sabil:reciters'),
  series: () => ipcRenderer.invoke('sabil:series'),
  seriesLessons: (playlistId: string, limit?: number, force?: boolean): Promise<Lesson[]> =>
    ipcRenderer.invoke('sabil:series-lessons', playlistId, limit, force === true),
  rssLessons: (rssUrl: string, limit?: number, force?: boolean): Promise<Lesson[]> =>
    ipcRenderer.invoke('sabil:rss-lessons', rssUrl, limit, force === true),
  archiveLessons: (archiveId: string, limit?: number, force?: boolean): Promise<Lesson[]> =>
    ipcRenderer.invoke('sabil:archive-lessons', archiveId, limit, force === true),

  thumb: (videoId: string): Promise<string | null> => ipcRenderer.invoke('sabil:thumb', videoId),
  seriesThumb: (playlistId: string): Promise<string | null> => ipcRenderer.invoke('sabil:series-thumb', playlistId),

  wirdLog: () => ipcRenderer.invoke('sabil:wird-log'),
  wirdToggle: (dateKey: string, item: string, done: boolean) =>
    ipcRenderer.invoke('sabil:wird-toggle', dateKey, item, done),

  khatmas: () => ipcRenderer.invoke('sabil:khatmas'),
  khatmaCreate: (name: string, parts: number, names: string[]) =>
    ipcRenderer.invoke('sabil:khatma-create', name, parts, names),
  khatmaDelete: (id: string) => ipcRenderer.invoke('sabil:khatma-delete', id),
  khatmaPage: (khatmaId: string, partId: string, page: number, isRead: boolean) =>
    ipcRenderer.invoke('sabil:khatma-page', khatmaId, partId, page, isRead),
  khatmaCode: (khatmaId: string, partId: string) => ipcRenderer.invoke('sabil:khatma-code', khatmaId, partId),
  khatmaApply: (khatmaId: string, code: string) => ipcRenderer.invoke('sabil:khatma-apply', khatmaId, code),

  lessonsIndex: () => ipcRenderer.invoke('sabil:lessons-index'),
  suraPages: () => ipcRenderer.invoke('sabil:sura-pages'),

  playlists: () => ipcRenderer.invoke('sabil:playlists'),
  favorites: () => ipcRenderer.invoke('sabil:favorites'),
  favoriteToggle: (item: unknown) => ipcRenderer.invoke('sabil:favorite-toggle', item),
  playlistCreate: (name: string) => ipcRenderer.invoke('sabil:playlist-create', name),
  playlistRename: (id: string, name: string) => ipcRenderer.invoke('sabil:playlist-rename', id, name),
  playlistDelete: (id: string) => ipcRenderer.invoke('sabil:playlist-delete', id),
  playlistAdd: (id: string, item: unknown) => ipcRenderer.invoke('sabil:playlist-add', id, item),
  playlistRemove: (id: string, videoId: string) => ipcRenderer.invoke('sabil:playlist-remove', id, videoId),
  playlistMove: (id: string, videoId: string, direction: number) =>
    ipcRenderer.invoke('sabil:playlist-move', id, videoId, direction),
  playlistCode: (id: string) => ipcRenderer.invoke('sabil:playlist-code', id),
  playlistImport: (code: string) => ipcRenderer.invoke('sabil:playlist-import', code),

  recitePlan: (editionId: string, sura: number, ayahCount: number) =>
    ipcRenderer.invoke('sabil:recite-plan', editionId, sura, ayahCount),
  reciteDownload: (editionId: string, sura: number, ayahCount: number) =>
    ipcRenderer.invoke('sabil:recite-download', editionId, sura, ayahCount),

  updateState: () => ipcRenderer.invoke('sabil:update-state'),
  checkUpdate: () => ipcRenderer.invoke('sabil:update-check'),
  installUpdate: () => ipcRenderer.invoke('sabil:update-install'),
  onUpdate: (listener: (state: unknown) => void) => {
    const handler = (_event: unknown, state: unknown): void => listener(state)
    ipcRenderer.on('sabil:update', handler)
    return () => ipcRenderer.removeListener('sabil:update', handler)
  },

  mushafMeta: () => ipcRenderer.invoke('sabil:mushaf-meta'),
  mushafPage: (page: number) => ipcRenderer.invoke('sabil:mushaf-page', page),
  mushafOpen: (page: number) => ipcRenderer.invoke('sabil:mushaf-open', page),
  /** The saved reading position for the home card; null when nothing is saved. */
  mushafResume: (): Promise<{ page: number; sura: number | null; suraName: string | null; at: string | null } | null> =>
    ipcRenderer.invoke('sabil:mushaf-resume'),
  mushafBookmark: (page: number) => ipcRenderer.invoke('sabil:mushaf-bookmark', page),
  mushafVerseMarks: (): Promise<{ marks: Array<{ sura: number; aya: number; page: number }> }> =>
    ipcRenderer.invoke('sabil:mushaf-verse-marks'),
  mushafVerseMark: (sura: number, aya: number, page: number) =>
    ipcRenderer.invoke('sabil:mushaf-verse-mark', sura, aya, page),
  mushafSearch: (query: string) => ipcRenderer.invoke('sabil:mushaf-search', query),

  localMedia: (input: { videoId: string; localPath?: string | null; kind: 'audio' | 'video' }): Promise<StreamSource | null> =>
    ipcRenderer.invoke('sabil:local-media', input),
  streamWithCookies: (input: { videoId: string; kind: 'audio' | 'video'; browser?: string | null }): Promise<StreamSource> =>
    ipcRenderer.invoke('sabil:stream-cookies', input),
  youtubeSignIn: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('sabil:youtube-signin'),

  positions: (): Promise<PlaybackPosition[]> => ipcRenderer.invoke('sabil:positions'),
  savePosition: (position: PlaybackPosition) => ipcRenderer.invoke('sabil:position-set', position),
  clearPosition: (videoId: string) => ipcRenderer.invoke('sabil:position-clear', videoId),

  installTool: (which: 'ytdlp' | 'ytdlp-newest' | 'ffmpeg'): Promise<ToolState> => ipcRenderer.invoke('sabil:install-tool', which),
  saveImage: (dataUrl: string, suggestedName: string): Promise<SaveResult> =>
    ipcRenderer.invoke('sabil:save-image', dataUrl, suggestedName),
  notify: (title: string, body: string, silent = false): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('sabil:notify', title, body, silent),

  onJobs: (cb: (jobs: DownloadJob[]) => void) => {
    const listener = (_event: unknown, jobs: DownloadJob[]): void => cb(jobs)
    ipcRenderer.on('sabil:jobs', listener)
    return () => ipcRenderer.removeListener('sabil:jobs', listener)
  },
  onTools: (cb: (tools: ToolState) => void) => {
    const listener = (_event: unknown, tools: ToolState): void => cb(tools)
    ipcRenderer.on('sabil:tools', listener)
    return () => ipcRenderer.removeListener('sabil:tools', listener)
  },
  onToolProgress: (cb: (progress: ToolProgress) => void) => {
    const listener = (_event: unknown, progress: ToolProgress): void => cb(progress)
    ipcRenderer.on('sabil:tool-progress', listener)
    return () => ipcRenderer.removeListener('sabil:tool-progress', listener)
  }
}

export type SabilApi = typeof api

contextBridge.exposeInMainWorld('sabil', api)
