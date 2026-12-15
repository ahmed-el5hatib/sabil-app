/**
 * Pure download-plan helpers for the isolated YouTube adapter.
 */

export type AudioFormat = 'mp3' | 'm4a' | 'native'

export interface AudioChoice {
  format: AudioFormat
  bitrateKbps: number
}

export const AUDIO_BITRATES: Record<Exclude<AudioFormat, 'native'>, number[]> = {
  mp3: [128, 192, 256, 320],
  m4a: [128, 192, 256]
}

export function audioArgs(audio: AudioChoice | null | undefined): string[] {
  if (!audio) return []
  if (audio.format === 'native') return []
  const allowed = AUDIO_BITRATES[audio.format]
  const bitrate = allowed.includes(audio.bitrateKbps) ? audio.bitrateKbps : 192
  return ['--extract-audio', '--audio-format', audio.format, '--audio-quality', `${bitrate}K`]
}

export function audioSelector(audio: AudioChoice | null | undefined): string | null {
  if (!audio) return null
  if (audio.format === 'native') return 'bestaudio[ext=m4a]/bestaudio'
  return 'bestaudio/best'
}

export interface PlaylistEntry {
  index: number
  id: string | null
  title: string
  durationSeconds: number | null
  url: string | null
}

export interface PlaylistSummary {
  title: string
  uploader: string | null
  count: number
  countExact: boolean
  entries: PlaylistEntry[]
  truncated: boolean
}

export interface RawPlaylistInfo {
  _type?: string
  id?: string
  title?: string
  uploader?: string | null
  channel?: string | null
  playlist_count?: number | null
  entries?: Array<{
    id?: string
    title?: string
    duration?: number | null
    url?: string
    webpage_url?: string
    _type?: string
  }> | null
}

export function parsePlaylistDump(
  info: RawPlaylistInfo | null | undefined,
  shownLimit = 50
): PlaylistSummary {
  const rawEntries = Array.isArray(info?.entries) ? info!.entries! : []
  const entries: PlaylistEntry[] = rawEntries.slice(0, Math.max(1, shownLimit)).map((entry, position) => ({
    index: position + 1,
    id: entry?.id ? String(entry.id) : null,
    title: entry?.title ? String(entry.title) : entry?.id ? String(entry.id) : `#${position + 1}`,
    durationSeconds: typeof entry?.duration === 'number' ? entry.duration : null,
    url: entry?.webpage_url ? String(entry.webpage_url) : entry?.url ? String(entry.url) : null
  }))
  const reported = typeof info?.playlist_count === 'number' ? info.playlist_count : null
  const count = reported ?? entries.length
  return {
    title: info?.title ? String(info.title) : 'قائمة',
    uploader: info?.uploader ?? info?.channel ?? null,
    count,
    countExact: reported !== null,
    entries,
    truncated: count > entries.length
  }
}

export function buildItemSpec(indexes: number[]): string | null {
  const clean = [...new Set(indexes.filter((value) => Number.isInteger(value) && value > 0))].sort((a, b) => a - b)
  if (clean.length === 0) return null
  const ranges: string[] = []
  let start = clean[0]
  let previous = clean[0]
  for (const value of clean.slice(1)) {
    if (value === previous + 1) {
      previous = value
      continue
    }
    ranges.push(start === previous ? `${start}` : `${start}-${previous}`)
    start = value
    previous = value
  }
  ranges.push(start === previous ? `${start}` : `${start}-${previous}`)
  return ranges.join(',')
}

export type DownloadScope = 'single' | 'playlist'

export interface DownloadPlan {
  scope: DownloadScope
  items?: number[] | null
  audio?: AudioChoice | null
}

export function planArgs(plan: DownloadPlan): string[] {
  const args: string[] = []
  if (plan.scope === 'playlist') {
    args.push('--yes-playlist')
    const spec = buildItemSpec(plan.items ?? [])
    if (spec) args.push('--playlist-items', spec)
  } else {
    args.push('--no-playlist')
  }
  args.push(...audioArgs(plan.audio))
  return args
}

export type PlaylistQuality = 'best' | '1080' | '720' | '480'

export function qualitySelector(quality: PlaylistQuality): string {
  if (quality === 'best') return 'bestvideo*+bestaudio/best'
  return `bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]`
}
