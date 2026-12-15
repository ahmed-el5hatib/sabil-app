/**
 * Shared pure core tests: Mushaf metadata/index/search, playlists/favorites,
 * khatma default Arabic-Indic names, and channel merging.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildMushafMeta, buildMushafPage, pageOfAyah, searchMushaf } from '../src/shared/mushaf.ts'
import { createPlaylistData, FAVORITES_ID, toggleFavoriteData } from '../src/shared/playlists.ts'
import { createKhatmaData, deleteKhatmaData } from '../src/shared/khatma.ts'
import { mergeChannels } from '../src/shared/channels.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const quran = JSON.parse(fs.readFileSync(path.join(root, 'src/shared/content/quran.json'), 'utf8'))

test('mushaf meta carries sura.start so every sura jumps to its true Madina page', () => {
  const meta = buildMushafMeta(quran)
  assert.equal(meta.suras.length, 114)
  assert.equal(pageOfAyah(meta.pages, meta.suras[0].start), 1) // الفاتحة
  assert.equal(pageOfAyah(meta.pages, meta.suras[1].start), 2) // البقرة
  assert.equal(pageOfAyah(meta.pages, meta.suras[2].start), 50) // آل عمران
  assert.equal(pageOfAyah(meta.pages, meta.suras[4].start), 106) // المائدة
  assert.equal(pageOfAyah(meta.pages, meta.suras[113].start), 604) // الناس
})

test('mushaf page juzLabel uses Arabic-Indic digits and search finds Ayat without tashkeel', () => {
  const p50 = buildMushafPage(quran, 50)
  assert.equal(p50.juzLabel, 'الجزء ٣')
  const hits = searchMushaf(quran, 'الحمد لله رب العالمين')
  assert.ok(hits.length >= 1)
  assert.equal(hits[0].page, 1)
})

test('favorites live alongside custom playlists and toggle cleanly', () => {
  let state = { version: 1, playlists: [], favorites: [] }
  let res = toggleFavoriteData(state, { videoId: 'abc12345678', title: 'درس', channel: 'الشيخ', durationSeconds: 600 })
  assert.equal(res.favored, true)
  state = res.data
  assert.equal(state.favorites.length, 1)
  assert.equal(FAVORITES_ID, 'sabil-favorites')
  res = toggleFavoriteData(state, { videoId: 'abc12345678', title: 'درس', channel: 'الشيخ', durationSeconds: 600 })
  assert.equal(res.favored, false)
  state = res.data
  assert.equal(state.favorites.length, 0)
  const created = createPlaylistData(state, 'تفسير رمضان')
  assert.equal(created.playlists.length, 1)
  assert.equal(created.playlists[0].name, 'تفسير رمضان')
})

test('khatma names parts 11..60 with Arabic-Indic digits and supports delete', () => {
  const data = createKhatmaData({ khatmas: [] }, 'ختمة رمضان', 30, [])
  const k = data.khatmas[0]
  assert.equal(k.parts.length, 30)
  assert.equal(k.parts[10].name, 'الجزء ١١')
  assert.equal(k.parts[29].name, 'الجزء ٣٠')
  const after = deleteKhatmaData(data, k.id)
  assert.equal(after.khatmas.length, 0)
})

test('mergeChannels preserves userAdded channels as playable', () => {
  const merged = mergeChannels(
    [{ id: 'seed-1', name: 'قناة موثقة', url: 'https://www.youtube.com/@a/videos', verified: true }],
    [{ id: 'user-1', name: 'قناتي', url: 'https://www.youtube.com/@b/videos', channelId: null, verified: false, note: null, addedAt: 1 }]
  )
  const custom = merged.find((c) => c.id === 'user-1')
  assert.ok(custom)
  assert.equal(custom.userAdded, true)
})
