/** A channel the lessons tab reads. A channel is data, never a constant in code. */
export interface Channel {
  id: string
  name: string
  /** The address the app lists from, usually .../videos. */
  url: string
  channelId: string | null
  /**
   * True when the channel has been verified as the person's own or their
   * institution's. User-added channels carry `userAdded: true` so the person
   * who added them can always browse and play them.
   */
  verified: boolean
  userAdded?: boolean
  note: string | null
  /** The name the channel uses itself, when we show an Arabic one. */
  sourceName?: string | null
  /**
   * What the channel actually holds. A reciter channel is recitation of the
   * Quran, not teaching, so it belongs with the mushaf and never in lessons.
   */
  kind?: 'lesson' | 'recitation'
  /** The topic the catalogue lists it under: تفسير، تجويد، سيرة… */
  category?: string | null
  /** The person (sheikh / podcast) this source belongs to, so scattered channels group together. */
  person?: string | null
  addedAt: number
}

export interface SeriesEntry {
  title: string
  author: string
  channelId: string
  channelName?: string
  playlistId: string | null
  episodes: number
  category: string
  kind: 'podcast' | 'videos'
  /** Optional representative video id for thumbnail caching. */
  firstVideoId?: string | null
  /** Optional official podcast RSS feed URL for direct licensed audio playback & download. */
  rssUrl?: string | null
  /** Optional public Archive.org audio collection id (direct licensed MP3 playback & download). */
  archiveId?: string | null
}

export interface Lesson {
  videoId: string
  title: string
  durationSeconds: number | null
  url: string
  /** Optional direct licensed audio URL (mp3quran, archive.org, sheikh's site). */
  audioUrl?: string | null
}

export interface ChannelLessons {
  channelId: string
  lessons: Lesson[]
  /** How many items the source says the list holds, when it says. */
  total?: number | null
  /** True when the list has more pages to read. */
  hasMore?: boolean
  fetchedAt: number | null
  error: string | null
}

export type Quality = 'best' | '1080' | '720' | '480'

export type Theme = 'cream' | 'dark' | 'emerald' | 'andalus' | 'oled' | 'sepia' | 'system'

export interface CustomLocation {
  lat: number
  lng: number
  label: string
  updatedAt?: number
}

export interface PrayerOffsets {
  fajr?: number
  sunrise?: number
  dhuhr?: number
  asr?: number
  maghrib?: number
  isha?: number
}

export interface Settings {
  /** Cream is the default the app opens in; dark is an option. */
  theme: Theme
  downloadDir: string
  quality: Quality
  audioOnly: boolean
  /** Shorts live on their own tab; this only decides whether they are listed too. */
  showShorts: boolean
  maxConcurrent: number
  /** What he said he cares about on first run; editable in settings. */
  interests: string[]
  /** Channels he picked as favourites, by id, which lift their lessons. */
  preferredChannels: string[]
  /** Recitation editions he starred; they float to the top of the list. */
  favouriteReciters: string[]
  ytdlpPath: string | null
  ffmpegPath: string | null
  cookiesFromBrowser: string | null
  /** Auto-mark pages in active Khatma when advancing pages in the Mushaf. */
  autoKhatma: boolean
  /** Selected city id for 100% offline astronomical prayer times. */
  prayerCityId: string
  /** Whether to compute prayer times & Qibla from device GPS / custom coordinates. */
  prayerUseGps?: boolean
  /** Device-local GPS or manually entered coordinates (never leaves device). */
  prayerCustomLocation?: CustomLocation | null
  /** Optional fine-tuning minute offsets (-15..+15) per prayer to match local mosque. */
  prayerOffsets?: PrayerOffsets
  /** Prayer time calculation method ('auto' uses city/region default). */
  prayerMethod: 'auto' | 'egypt' | 'makkah' | 'mwl' | 'karachi'
  /** Asr juristic method ('shafi' = majority, 'hanafi'). */
  prayerMadhhab: 'shafi' | 'hanafi'
  /** Default offline Tafsir book opened inside the Mushaf. */
  tafsirBook: TafsirBookId
  /** Persisted player volume (0..1). */
  volume: number
}

/** One recitation edition: a reciter in a particular rewaya. */
export interface RecitationEdition {
  id: string
  name: string
  rewaya: string
  style: string
  /** Per-ayah files, when the source has them. */
  ayahBase: string | null
  /** Whole-sura files. */
  surahBase: string | null
  /** اسم المصدر اللي بيتحمّل منه الصوت (بيتعرض للمستخدم) */
  source?: string
  sourceUrl?: string
  /** أسماء الملفات: 001.mp3 (padded) أو 1.mp3 (plain) */
  surahPattern?: 'padded' | 'plain'
  /** مجموعة مختارة مش مصحف كامل: القائمة بتحدد المتاح بالظبط */
  partial?: boolean
  /** السور المتاحة فعلاً واسم الملف لكل واحدة */
  tracks?: Array<{ sura: number; file: string; selection?: boolean }>
  /** الجهة اللي لازم تظهر منسوبة (شروط استخدام المصدر) */
  credit?: string
  creditUrl?: string
  /** التحميل للأوفلاين مسموح؟ بعض المصادر بتمنع حفظ الملفات */
  downloadAllowed?: boolean
  /** استثناءات أسماء ملفات لسور معينة (99.mp3 بدل 099.mp3) */
  fileOverrides?: Record<string, string>
  suras: number
}

export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'stopped'

export type DownloadSourceKind = 'licensed' | 'youtube'

export interface DownloadJob {
  id: string
  url: string
  videoId?: string | null
  title: string
  channel?: string | null
  scope: 'single' | 'playlist'
  quality: Quality
  audioOnly: boolean
  sourceKind?: DownloadSourceKind
  status: JobStatus
  downloaded: number
  total: number | null
  speed: number
  etaSeconds: number | null
  filePath: string | null
  error: string | null
  log: string[]
  createdAt: number
  finishedAt: number | null
}

export interface DownloadRequest {
  url: string
  videoId?: string | null
  title: string
  channel?: string | null
  scope: 'single' | 'playlist'
  quality: Quality
  audioOnly: boolean
  /** Licensed HTTP sources are tried first; YouTube is isolated behind its own adapter. */
  sourceKind?: DownloadSourceKind
}

export interface ToolState {
  ytdlp: {
    available: boolean
    path: string | null
    version: string | null
    how: string | null
    trust: 'missing' | 'verified' | 'unverified'
  }
  ffmpeg: { available: boolean; path: string | null }
}

export interface WirdItem {
  text: string
  ref: string
  repeat?: number
}

export interface WirdDay {
  dateKey: string
  verse: WirdItem
  dhikr: WirdItem
  dua: WirdItem
}

export interface DuaCategory {
  id: string
  title: string
  items: WirdItem[]
}

export interface AppState {
  settings: Settings
  tools: ToolState
  channels: Channel[]
  version: string
  platform: NodeJS.Platform | 'android'
}

/** Where a lesson stopped, so it can carry on from the same place next time. */
export interface PlaybackPosition {
  videoId: string
  title: string
  channel: string | null
  seconds: number
  durationSeconds: number | null
  at: number
  playlistId?: string | null
  audioUrl?: string | null
}

export interface StreamSource {
  url: string
  local: boolean
  kind: 'audio' | 'video'
}

export type HadithBookId =
  | 'bukhari'
  | 'muslim'
  | 'riyad-salihin'
  | 'bulugh-maram'
  | 'adab-mufrad'
  | 'nawawi40'
export type TafsirBookId = 'tafsir-muyassar' | 'tafsir-saadi' | 'tafsir-ibn-kathir'
export type ProseBookId = 'qisas-anbiya'
export type LibraryBookId = HadithBookId | TafsirBookId | ProseBookId

/** A prose book: chapters kept in order and keyed by their own index. */
export interface ProseChapter {
  index: number
  volume: string
  title: string
  paragraphs: string[]
}

export interface ProseBookInfo {
  id: ProseBookId
  title: string
  author: string
  source: string
  licence: string
  licenceUrl: string
  sourceUrl: string
  note: string
  chapterCount: number
  wordCount: number
}

export interface ProseChapterHit {
  index: number
  title: string
  snippet: string
}

export interface LibraryCatalogEntry {
  id: LibraryBookId
  kind: 'hadith' | 'tafsir' | 'book'
  title: string
  author: string
  subtitle: string
}

/** المكتبة: a hadith exactly as the shipped source file carries it. */
export interface LibraryHadith {
  n: number
  book: number
  text: string
  chapterTitle?: string
}

export interface LibraryInfo {
  id?: LibraryBookId
  title?: string
  author?: string
  source: string
  edition: string
  licence: string
  sourceUrl: string
  count: number
  sections: number
}

export interface LibraryBook {
  book: number
  count: number
  title?: string
}

export interface LibrarySearchResult {
  total: number
  hits: LibraryHadith[]
  missing?: boolean
}

export interface TafsirAyahResult {
  bookId: TafsirBookId
  title: string
  author: string
  text: string | null
  missing?: boolean
}

export interface TafsirSearchHit {
  sura: number
  aya: number
  text: string
}

export interface TafsirSearchResult {
  total: number
  hits: TafsirSearchHit[]
  missing?: boolean
}

export interface Reflection {
  /** Stable key `${sura}:${aya}` */
  key: string
  sura: number
  aya: number
  page: number
  suraName: string
  ayahText: string
  note: string
  updatedAt: number
}

export interface AdhkarItem {
  id: string
  text: string
  repeat: number
  ref: string
}

export interface AdhkarCategory {
  id: string
  title: string
  subtitle: string
  items: AdhkarItem[]
}
