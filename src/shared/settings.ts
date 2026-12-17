/**
 * Settings: their shape, defaults, and normalization.
 * Shared so Desktop and Android never disagree about settings semantics.
 */
import type { Settings } from './types.js'

export function defaultSettings(downloadDir: string): Settings {
  return {
    downloadDir,
    quality: 'best',
    theme: 'cream',
    audioOnly: true,
    showShorts: false,
    maxConcurrent: 1,
    interests: [],
    preferredChannels: [],
    favouriteReciters: [],
    ytdlpPath: null,
    ffmpegPath: null,
    cookiesFromBrowser: null,
    autoKhatma: true,
    prayerCityId: 'cairo',
    prayerUseGps: false,
    prayerCustomLocation: null,
    prayerOffsets: {},
    prayerMethod: 'auto',
    prayerMadhhab: 'shafi',
    tafsirBook: 'tafsir-muyassar',
    volume: 1
  }
}

const QUALITIES = new Set(['best', '1080', '720', '480'])
const PRAYER_METHODS = new Set(['auto', 'egypt', 'makkah', 'mwl', 'karachi'])
const TAFSIR_BOOKS = new Set(['tafsir-muyassar', 'tafsir-saadi', 'tafsir-ibn-kathir'])

export function normalizeSettings(input: Partial<Settings> | null, downloadDir: string): Settings {
  const base = defaultSettings(downloadDir)
  if (!input || typeof input !== 'object') return base
  const quality = QUALITIES.has(String(input.quality)) ? (input.quality as Settings['quality']) : base.quality
  return {
    downloadDir: typeof input.downloadDir === 'string' && input.downloadDir.trim() ? input.downloadDir : base.downloadDir,
    quality,
    theme: input.theme === 'dark' || input.theme === 'system' ? input.theme : 'cream',
    audioOnly: input.audioOnly !== false,
    showShorts: input.showShorts === true,
    maxConcurrent: Math.min(3, Math.max(1, Math.round(Number(input.maxConcurrent) || 1))),
    interests: Array.isArray(input.interests)
      ? input.interests.filter((entry): entry is string => typeof entry === 'string').slice(0, 20)
      : base.interests,
    preferredChannels: Array.isArray(input.preferredChannels)
      ? input.preferredChannels.filter((entry): entry is string => typeof entry === 'string').slice(0, 60)
      : base.preferredChannels,
    favouriteReciters: Array.isArray(input.favouriteReciters)
      ? input.favouriteReciters.filter((entry): entry is string => typeof entry === 'string').slice(0, 200)
      : base.favouriteReciters,
    ytdlpPath: typeof input.ytdlpPath === 'string' && input.ytdlpPath.trim() ? input.ytdlpPath : null,
    ffmpegPath: typeof input.ffmpegPath === 'string' && input.ffmpegPath.trim() ? input.ffmpegPath : null,
    cookiesFromBrowser:
      typeof input.cookiesFromBrowser === 'string' && input.cookiesFromBrowser.trim() ? input.cookiesFromBrowser : null,
    autoKhatma: input.autoKhatma !== false,
    prayerCityId: typeof input.prayerCityId === 'string' && input.prayerCityId.trim() ? input.prayerCityId : base.prayerCityId,
    prayerUseGps: input.prayerUseGps === true,
    prayerCustomLocation:
      input.prayerCustomLocation &&
      typeof input.prayerCustomLocation === 'object' &&
      typeof input.prayerCustomLocation.lat === 'number' &&
      typeof input.prayerCustomLocation.lng === 'number' &&
      Number.isFinite(input.prayerCustomLocation.lat) &&
      Number.isFinite(input.prayerCustomLocation.lng) &&
      Math.abs(input.prayerCustomLocation.lat) <= 90 &&
      Math.abs(input.prayerCustomLocation.lng) <= 180
        ? {
            lat: Number(input.prayerCustomLocation.lat.toFixed(5)),
            lng: Number(input.prayerCustomLocation.lng.toFixed(5)),
            label:
              typeof input.prayerCustomLocation.label === 'string' && input.prayerCustomLocation.label.trim()
                ? input.prayerCustomLocation.label.trim().slice(0, 60)
                : 'موقعك الحالي',
            updatedAt:
              typeof input.prayerCustomLocation.updatedAt === 'number' ? input.prayerCustomLocation.updatedAt : undefined
          }
        : null,
    prayerOffsets: (() => {
      const raw = input.prayerOffsets
      if (!raw || typeof raw !== 'object') return {}
      const out: NonNullable<Settings['prayerOffsets']> = {}
      for (const key of ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const) {
        const v = Number((raw as Record<string, unknown>)[key])
        if (Number.isFinite(v) && v !== 0) {
          out[key] = Math.max(-15, Math.min(15, Math.round(v)))
        }
      }
      return out
    })(),
    prayerMethod: PRAYER_METHODS.has(String(input.prayerMethod))
      ? (input.prayerMethod as Settings['prayerMethod'])
      : base.prayerMethod,
    prayerMadhhab: input.prayerMadhhab === 'hanafi' ? 'hanafi' : 'shafi',
    tafsirBook: TAFSIR_BOOKS.has(String(input.tafsirBook))
      ? (input.tafsirBook as Settings['tafsirBook'])
      : base.tafsirBook,
    volume:
      typeof input.volume === 'number' && Number.isFinite(input.volume)
        ? Math.max(0, Math.min(1, input.volume))
        : base.volume
  }
}
