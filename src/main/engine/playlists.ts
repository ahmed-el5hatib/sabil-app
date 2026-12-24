/**
 * File-backed + zlib code wrapper around src/shared/playlists.ts.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { extractShareCodePayload } from '../../shared/share-code.js'
import {
  FAVORITES_ID,
  PLAYLIST_CODE_PREFIX,
  addToPlaylistData,
  createPlaylistData,
  deletePlaylistData,
  moveInPlaylistData,
  normalizePlaylistFile,
  parseImportedPlaylistPayload,
  removeFromPlaylistData,
  renamePlaylistData,
  toggleFavoriteData,
  type Playlist,
  type PlaylistFile,
  type PlaylistItem
} from '../../shared/playlists.js'

export { FAVORITES_ID, type Playlist, type PlaylistFile, type PlaylistItem }

function read(file: string): PlaylistFile {
  try {
    return normalizePlaylistFile(JSON.parse(fs.readFileSync(file, 'utf8')))
  } catch {
    return { version: 1, playlists: [], favorites: [] }
  }
}

function write(file: string, data: PlaylistFile): PlaylistFile {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, file)
  return data
}

export function listPlaylists(file: string): Playlist[] {
  return read(file).playlists
}

export function listFavorites(file: string): PlaylistItem[] {
  return read(file).favorites
}

export function createPlaylist(file: string, name: string): PlaylistFile {
  return write(file, createPlaylistData(read(file), name))
}

export function renamePlaylist(file: string, id: string, name: string): PlaylistFile {
  return write(file, renamePlaylistData(read(file), id, name))
}

export function deletePlaylist(file: string, id: string): PlaylistFile {
  return write(file, deletePlaylistData(read(file), id))
}

export function addToPlaylist(file: string, id: string, item: Partial<PlaylistItem>): PlaylistFile {
  return write(file, addToPlaylistData(read(file), id, item))
}

export function removeFromPlaylist(file: string, id: string, videoId: string): PlaylistFile {
  return write(file, removeFromPlaylistData(read(file), id, videoId))
}

export function moveInPlaylist(file: string, id: string, videoId: string, direction: -1 | 1): PlaylistFile {
  return write(file, moveInPlaylistData(read(file), id, videoId, direction))
}

export function toggleFavorite(file: string, item: Partial<PlaylistItem>): { favorites: PlaylistItem[]; favored: boolean } {
  const { data, favored } = toggleFavoriteData(read(file), item)
  write(file, data)
  return { favorites: data.favorites, favored }
}

export function encodePlaylist(list: Playlist): string {
  const payload = {
    n: list.name,
    items: list.items.map((item) => ({ v: item.videoId, t: item.title, c: item.channel, d: item.durationSeconds }))
  }
  const packed = zlib.deflateRawSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 })
  return `${PLAYLIST_CODE_PREFIX}${packed.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
}

export interface ImportResult {
  playlist: Playlist | null
  imported: number
  skipped: number
  error: string | null
}

export function importPlaylist(file: string, code: string): ImportResult & { data?: PlaylistFile } {
  const raw = extractShareCodePayload(code)
  if (!raw) return { playlist: null, imported: 0, skipped: 0, error: 'الكود فاضي.' }
  let payload: { n?: string; items?: Array<Record<string, unknown>> }
  try {
    const buffer = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    payload = JSON.parse(zlib.inflateRawSync(buffer).toString('utf8')) as typeof payload
  } catch {
    return { playlist: null, imported: 0, skipped: 0, error: 'الكود مش مفهوم. اتأكد إنه اتنسخ كامل.' }
  }
  const parsed = parseImportedPlaylistPayload(payload)
  const current = read(file)
  const created = createPlaylistData(current, parsed.name)
  const copy: Playlist = { ...created.playlists[0], items: parsed.items }
  const next: PlaylistFile = { ...created, playlists: [copy, ...created.playlists.slice(1)] }
  return { playlist: copy, imported: parsed.items.length, skipped: parsed.skipped, error: null, data: write(file, next) }
}
