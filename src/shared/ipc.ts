export type {
  AdhkarCategory,
  AppState,
  Channel,
  ChannelLessons,
  DownloadJob,
  DownloadRequest,
  DuaCategory,
  HadithBookId,
  JobStatus,
  Lesson,
  LibraryBook,
  LibraryBookId,
  LibraryHadith,
  LibraryInfo,
  LibrarySearchResult,
  PlaybackPosition,
  Quality,
  Reflection,
  Settings,
  StreamSource,
  TafsirAyahResult,
  TafsirBookId,
  TafsirSearchResult,
  ToolState,
  WirdDay,
  WirdItem
} from './types.js'

export interface ToolProgress {
  tool: string
  received: number
  total: number | null
}

export interface SaveResult {
  ok: boolean
  path?: string
  reason?: string
  error?: string
}
