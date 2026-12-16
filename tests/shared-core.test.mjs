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
import { mergeChannels, normalizeSeedChannels, parseChannelInput } from '../src/shared/channels.ts'
import { matchTafsirForSura, TASBIH_PRESETS } from '../src/shared/companion.ts'
import { buildDirectory, curatedShelves } from '../src/shared/directory.ts'
import { extractRssFeedTitle, parsePodcastRss } from '../src/shared/rss.ts'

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

test('parseChannelInput accepts every YouTube playlist/channel variant and podcast RSS URLs', () => {
  const pl1 = parseChannelInput('https://youtube.com/playlist?list=PLt5Z861eAyAIjP5wfoMZtet6PG6TtCMVc&si=yrfcxh-PJ6SBM4xu')
  assert.equal(pl1.kind, 'playlist')
  assert.equal(pl1.id, 'pl:PLt5Z861eAyAIjP5wfoMZtet6PG6TtCMVc')
  assert.equal(pl1.url, 'https://www.youtube.com/playlist?list=PLt5Z861eAyAIjP5wfoMZtet6PG6TtCMVc')

  const pl2 = parseChannelInput('شاهد القائمة: https://youtu.be/ztiQvFf81wk?list=PLhKrJU_9DBveDxTHmTI850V0Hy6qLX-RQ&si=abc')
  assert.equal(pl2.kind, 'playlist')
  assert.equal(pl2.playlistId, 'PLhKrJU_9DBveDxTHmTI850V0Hy6qLX-RQ')

  const pl3 = parseChannelInput('music.youtube.com/playlist?list=PLSa2IjQHgMfk')
  assert.equal(pl3.kind, 'playlist')
  assert.equal(pl3.playlistId, 'PLSa2IjQHgMfk')

  const pl4 = parseChannelInput('https://m.youtube.com/watch?v=RhTxjl_W_BM&list=PLCpK4282MCT-lBXi4Nodjzq1TDZsK9qwr')
  assert.equal(pl4.kind, 'playlist')
  assert.equal(pl4.playlistId, 'PLCpK4282MCT-lBXi4Nodjzq1TDZsK9qwr')

  const ch = parseChannelInput('https://www.youtube.com/@ZadAmgadSamir/playlists')
  assert.equal(ch.kind, 'channel')
  assert.equal(ch.url, 'https://www.youtube.com/@ZadAmgadSamir/videos')

  const rss = parseChannelInput('https://feeds.simplecast.com/flyig0Ev')
  assert.equal(rss.kind, 'rss')
  assert.ok(rss.id.startsWith('rss:'))
})

test('parsePodcastRss extracts audio enclosures, Arabic titles, and durations', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
    <channel>
      <title><![CDATA[بودكاست وعي]]></title>
      <item>
        <title><![CDATA[وعي ١١٥ | عمرو بن الجموح]]></title>
        <guid>waie-115</guid>
        <enclosure url="https://feeds.soundcloud.com/stream/123.mp3" type="audio/mpeg" />
        <itunes:duration>01:05:30</itunes:duration>
      </item>
    </channel>
  </rss>`
  assert.equal(extractRssFeedTitle(xml), 'بودكاست وعي')
  const eps = parsePodcastRss(xml, 10)
  assert.equal(eps.length, 1)
  assert.equal(eps[0].title, 'وعي ١١٥ | عمرو بن الجموح')
  assert.equal(eps[0].audioUrl, 'https://feeds.soundcloud.com/stream/123.mp3')
  assert.equal(eps[0].durationSeconds, 3930)
  assert.ok(eps[0].videoId.startsWith('rss:'))
})

test('catalog removes Ragheb El-Sergani & Ayman Suwaid and groups Amgad Samir into one person', () => {
  const channelsJson = JSON.parse(fs.readFileSync(path.join(root, 'src/shared/content/channels.json'), 'utf8'))
  const seriesJson = JSON.parse(fs.readFileSync(path.join(root, 'src/shared/content/series.json'), 'utf8'))
  const channels = normalizeSeedChannels(channelsJson.channels)
  assert.equal(channels.some((c) => c.id === 'UCKtLDrh3IgxwcZtxiTvOQAA' || c.id === 'UCCFclvIzI-oqdzQcJ-OOhEg'), false)

  const dir = buildDirectory(channels, seriesJson.series)
  assert.ok(dir.people[0].name.includes('الشعراوي'))
  assert.ok(dir.people[1].name.includes('أمجد سمير'))
  const amgadMatches = [...dir.people, ...dir.podcasts].filter((p) => p.name.includes('أمجد سمير'))
  assert.equal(amgadMatches.length, 1)
  assert.ok(amgadMatches[0].sources.length >= 20)

  const shelves = curatedShelves(seriesJson.series)
  const audioShelf = shelves.find((s) => s.id === 'audio')
  assert.ok(audioShelf && audioShelf.items.length >= 6)
})

test('matchTafsirForSura pairs sura-specific and complete-Quran tafsir offline and TASBIH_PRESETS are authentic', () => {
  const seriesJson = JSON.parse(fs.readFileSync(path.join(root, 'src/shared/content/series.json'), 'utf8'))
  const baqara = matchTafsirForSura(seriesJson.series, 'البقرة', 2)
  assert.ok(baqara.length >= 4)
  assert.ok(baqara[0].title.includes('البقرة'))
  const naba = matchTafsirForSura(seriesJson.series, 'النبأ', 78)
  assert.ok(naba.some((s) => s.title.includes('جزء عم')))
  assert.ok(TASBIH_PRESETS.length >= 6)
  assert.ok(TASBIH_PRESETS.every((p) => p.phrase.length > 0 && p.target > 0))
})
