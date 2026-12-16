/**
 * Single-source Archive.org audio series parser (Desktop + Android, zero fs deps).
 * Converts public archive.org audio collections (e.g. د. صلاح الصاوي — ما لا يسع المسلم جهله)
 * into playable, offline-downloadable licensed `Lesson[]` items.
 */
import type { Lesson } from './types.js'

interface ArchiveFileEntry {
  name?: string
  source?: string
  format?: string
  title?: string
  track?: string | number
  length?: string | number
}

interface ArchiveMetadataPayload {
  metadata?: { title?: string; creator?: string }
  files?: ArchiveFileEntry[]
}

export function extractArchiveId(url: string | null | undefined): string | null {
  if (!url) return null
  const match = /^https?:\/\/(?:www\.)?archive\.org\/(?:details|metadata|download)\/([A-Za-z0-9._-]+)/i.exec(url.trim())
  return match ? match[1] : null
}

function parseLength(raw: string | number | undefined): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw)
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed)
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null
  }
  const parts = trimmed.split(':').map((p) => Number(p))
  if (parts.some((n) => !Number.isFinite(n))) return null
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1])
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2])
  return null
}

function cleanEpisodeTitle(entry: ArchiveFileEntry): string {
  const raw = (entry.title && entry.title.trim()) || (entry.name ?? '')
  return raw
    .replace(/\.(?:mp3|m4a|ogg|opus|wav)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function naturalOrder(a: ArchiveFileEntry, b: ArchiveFileEntry): number {
  const ta = Number(String(a.track ?? '').split('/')[0])
  const tb = Number(String(b.track ?? '').split('/')[0])
  if (Number.isFinite(ta) && ta > 0 && Number.isFinite(tb) && tb > 0 && ta !== tb) return ta - tb
  return String(a.name ?? '').localeCompare(String(b.name ?? ''), 'en', { numeric: true })
}

export function parseArchiveAudioMetadata(archiveId: string, rawJson: unknown, limit = 200): Lesson[] {
  const payload = rawJson as ArchiveMetadataPayload | null
  if (!payload || !Array.isArray(payload.files)) return []

  const audioFiles = payload.files.filter((f) => {
    const name = String(f.name ?? '')
    return /\.(?:mp3|m4a|ogg)$/i.test(name) && !name.includes('_64kb') && !name.startsWith('__')
  })

  // Deduplicate by stem (prefer original mp3 over derivatives)
  const byStem = new Map<string, ArchiveFileEntry>()
  for (const file of audioFiles) {
    const name = String(file.name ?? '')
    const stem = name.replace(/\.[^.]+$/, '').toLowerCase()
    const prev = byStem.get(stem)
    if (!prev || (file.source === 'original' && prev.source !== 'original') || (/\.mp3$/i.test(name) && !/\.mp3$/i.test(prev.name ?? ''))) {
      byStem.set(stem, file)
    }
  }

  const ordered = [...byStem.values()].sort(naturalOrder).slice(0, Math.max(1, limit))
  return ordered.map((file, idx) => {
    const fileName = String(file.name ?? '')
    const encodedName = fileName
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/')
    const audioUrl = `https://archive.org/download/${encodeURIComponent(archiveId)}/${encodedName}`
    return {
      videoId: `archive:${archiveId}:${idx + 1}`,
      title: cleanEpisodeTitle(file) || `الدرس ${idx + 1}`,
      durationSeconds: parseLength(file.length),
      publishedAt: null,
      url: audioUrl,
      audioUrl
    }
  })
}
