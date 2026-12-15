/**
 * Pure Playlists (قوائمي) and Favorites (المفضلة) domain logic,
 * shared between Desktop and Android.
 */

export interface PlaylistItem {
  videoId: string
  title: string
  channel: string
  durationSeconds: number
  /** Optional direct licensed audio URL (e.g. mp3quran recitation item). */
  audioUrl?: string | null
  /** Optional playlist id when the item belongs to a curated series. */
  playlistId?: string | null
}

export interface Playlist {
  id: string
  name: string
  createdAt: number
  items: PlaylistItem[]
  /** Built-in list (such as المفضلة) that cannot be deleted or renamed. */
  system?: boolean
}

export interface PlaylistFile {
  version: 1
  playlists: Playlist[]
  favorites: PlaylistItem[]
}

export const PLAYLIST_CODE_PREFIX = 'سبيل:'
export const FAVORITES_ID = 'sabil-favorites'

function makeId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  return `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function cleanPlaylistItem(input: Partial<PlaylistItem>): PlaylistItem | null {
  const videoId = String(input.videoId ?? '').trim()
  if (!videoId) return null
  const out: PlaylistItem = {
    videoId,
    title: String(input.title ?? '').trim() || videoId,
    channel: String(input.channel ?? '').trim(),
    durationSeconds: Math.max(0, Number(input.durationSeconds) || 0)
  }
  if (input.audioUrl) out.audioUrl = String(input.audioUrl)
  if (input.playlistId) out.playlistId = String(input.playlistId)
  return out
}

export function normalizePlaylistFile(raw: unknown): PlaylistFile {
  const parsed = raw as Partial<PlaylistFile> | null
  const playlists = Array.isArray(parsed?.playlists)
    ? parsed!.playlists.filter((list) => list && typeof list.id === 'string')
    : []
  const favorites = Array.isArray(parsed?.favorites)
    ? parsed!.favorites.map((item) => cleanPlaylistItem(item)).filter((item): item is PlaylistItem => item !== null)
    : []
  return { version: 1, playlists, favorites }
}

export function createPlaylistData(data: PlaylistFile, name: string): PlaylistFile {
  const clean = name.trim() || 'قائمة جديدة'
  const created: Playlist = { id: makeId(), name: clean, createdAt: Date.now(), items: [] }
  return { ...data, playlists: [created, ...data.playlists] }
}

export function renamePlaylistData(data: PlaylistFile, id: string, name: string): PlaylistFile {
  const clean = name.trim()
  if (!clean) return data
  return {
    ...data,
    playlists: data.playlists.map((entry) => (entry.id === id && !entry.system ? { ...entry, name: clean } : entry))
  }
}

export function deletePlaylistData(data: PlaylistFile, id: string): PlaylistFile {
  return {
    ...data,
    playlists: data.playlists.filter((entry) => entry.id !== id || entry.system)
  }
}

export function addToPlaylistData(data: PlaylistFile, id: string, item: Partial<PlaylistItem>): PlaylistFile {
  const clean = cleanPlaylistItem(item)
  if (!clean) return data
  if (id === FAVORITES_ID) {
    if (data.favorites.some((entry) => entry.videoId === clean.videoId)) return data
    return { ...data, favorites: [clean, ...data.favorites] }
  }
  return {
    ...data,
    playlists: data.playlists.map((entry) => {
      if (entry.id !== id) return entry
      if (entry.items.some((existing) => existing.videoId === clean.videoId)) return entry
      return { ...entry, items: [...entry.items, clean] }
    })
  }
}

export function removeFromPlaylistData(data: PlaylistFile, id: string, videoId: string): PlaylistFile {
  if (id === FAVORITES_ID) {
    return { ...data, favorites: data.favorites.filter((entry) => entry.videoId !== videoId) }
  }
  return {
    ...data,
    playlists: data.playlists.map((entry) =>
      entry.id === id ? { ...entry, items: entry.items.filter((item) => item.videoId !== videoId) } : entry
    )
  }
}

export function moveInPlaylistData(
  data: PlaylistFile,
  id: string,
  videoId: string,
  direction: -1 | 1
): PlaylistFile {
  const reorder = (items: PlaylistItem[]): PlaylistItem[] => {
    const from = items.findIndex((entry) => entry.videoId === videoId)
    const to = from + direction
    if (from === -1 || to < 0 || to >= items.length) return items
    const next = [...items]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    return next
  }
  if (id === FAVORITES_ID) {
    return { ...data, favorites: reorder(data.favorites) }
  }
  return {
    ...data,
    playlists: data.playlists.map((entry) => (entry.id === id ? { ...entry, items: reorder(entry.items) } : entry))
  }
}

export function toggleFavoriteData(data: PlaylistFile, item: Partial<PlaylistItem>): { data: PlaylistFile; favored: boolean } {
  const clean = cleanPlaylistItem(item)
  if (!clean) return { data, favored: false }
  const exists = data.favorites.some((entry) => entry.videoId === clean.videoId)
  if (exists) {
    return {
      data: { ...data, favorites: data.favorites.filter((entry) => entry.videoId !== clean.videoId) },
      favored: false
    }
  }
  return {
    data: { ...data, favorites: [clean, ...data.favorites] },
    favored: true
  }
}

export function parseImportedPlaylistPayload(payload: {
  n?: string
  items?: Array<Record<string, unknown>>
}): { name: string; items: PlaylistItem[]; skipped: number } {
  const incoming = Array.isArray(payload.items) ? payload.items : []
  const items: PlaylistItem[] = []
  let skipped = 0
  for (const entry of incoming) {
    const clean = cleanPlaylistItem({
      videoId: String(entry['v'] ?? ''),
      title: String(entry['t'] ?? ''),
      channel: String(entry['c'] ?? ''),
      durationSeconds: Number(entry['d'] ?? 0)
    })
    if (clean) items.push(clean)
    else skipped += 1
  }
  return {
    name: (payload.n ?? 'قائمة مستوردة').trim() || 'قائمة مستوردة',
    items,
    skipped
  }
}
