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
import { computePrayerTimes, findPrayerCity, formatPrayerClock, nextPrayerInfo } from '../src/shared/prayer.ts'
import { indexHadithFile, LIBRARY_CATALOG, searchHadithIndex, searchTafsirFile, tafsirAyahFromFile } from '../src/shared/library-core.ts'
import { buildBackupPayload, parseBackupJson } from '../src/shared/backup.ts'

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

test('offline astronomical prayer times match Cairo and Makkah bounds and compute nextPrayerInfo', () => {
  const summerCairo = computePrayerTimes(new Date(2026, 5, 21), findPrayerCity('cairo'), { tzOffsetHours: 2 })
  assert.ok(summerCairo.fajr >= 180 && summerCairo.fajr <= 260, `unexpected Cairo Fajr: ${summerCairo.fajr}`)
  assert.ok(summerCairo.dhuhr >= 695 && summerCairo.dhuhr <= 730, `unexpected Cairo Dhuhr: ${summerCairo.dhuhr}`)
  assert.ok(summerCairo.maghrib >= 1115 && summerCairo.maghrib <= 1160, `unexpected Cairo Maghrib: ${summerCairo.maghrib}`)
  assert.ok(summerCairo.fajr < summerCairo.sunrise && summerCairo.sunrise < summerCairo.dhuhr)
  assert.ok(summerCairo.dhuhr < summerCairo.asr && summerCairo.asr < summerCairo.maghrib && summerCairo.maghrib < summerCairo.isha)

  const hanafi = computePrayerTimes(new Date(2026, 5, 21), findPrayerCity('cairo'), { tzOffsetHours: 2, madhhab: 'hanafi' })
  assert.ok(hanafi.asr > summerCairo.asr, 'Hanafi Asr must be later than Shafi Asr')

  const makkah = computePrayerTimes(new Date(2026, 0, 15), findPrayerCity('makkah'), { tzOffsetHours: 3 })
  assert.equal(makkah.isha - makkah.maghrib, 90, 'Umm al-Qura Isha is +90 min after Maghrib')
  assert.ok(formatPrayerClock(makkah.fajr).includes('ص'))

  const next = nextPrayerInfo(new Date(2026, 5, 21, 13, 0), summerCairo)
  assert.equal(next.key, 'asr')
  assert.ok(next.remainingMinutes > 0)
})

test('multi-book library-core indexes hadith books and resolves deduplicated pool tafsir cleanly', () => {
  assert.equal(LIBRARY_CATALOG.length, 5)
  const indexed = indexHadithFile('muslim', {
    title: 'صحيح مسلم',
    hadiths: [
      { n: 1, book: 1, text: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ' },
      { n: 2, book: 1, text: 'الدِّينُ النَّصِيحَةُ' }
    ]
  })
  assert.equal(indexed.info.count, 2)
  const hRes = searchHadithIndex(indexed, 'النصيحة')
  assert.equal(hRes.total, 1)
  assert.equal(hRes.hits[0].n, 2)

  const rawTafsir = {
    pool: ['الحمد لله رب العالمين: الثناء على الله بصفاته', 'الرحمن الرحيم: ذو الرحمة الواسعة'],
    suras: [[0, 0, 1]]
  }
  assert.equal(tafsirAyahFromFile(rawTafsir, 1, 1), rawTafsir.pool[0])
  assert.equal(tafsirAyahFromFile(rawTafsir, 1, 2), rawTafsir.pool[0])
  assert.equal(tafsirAyahFromFile(rawTafsir, 1, 3), rawTafsir.pool[1])
  const tHits = searchTafsirFile(rawTafsir, 'الرحمة')
  assert.equal(tHits.total, 1)
  assert.equal(tHits.hits[0].aya, 3)
  // Deduplicated pool hits should not repeat the same block twice for consecutive ayahs:
  const tDedup = searchTafsirFile(rawTafsir, 'الثناء')
  assert.equal(tDedup.total, 1)
})

test('backup payload round-trips cleanly and rejects invalid files with Arabic error', () => {
  const payload = buildBackupPayload({
    settings: { theme: 'dark', autoKhatma: true },
    reflections: [{ key: '1:1', sura: 1, aya: 1, page: 1, suraName: 'الفاتحة', ayahText: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ', note: 'خاطرة', updatedAt: 1 }]
  })
  const parsed = parseBackupJson(JSON.stringify(payload))
  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.equal(parsed.backup.version, 1)
    assert.equal(parsed.backup.data.reflections?.length, 1)
  }
  const bad = parseBackupJson('{"not":"sabil"}')
  assert.equal(bad.ok, false)
})

test('adhkar.json contains authentic Hisn al-Muslim categories with Arabic text and positive repeats', () => {
  const adhkar = JSON.parse(fs.readFileSync(path.join(root, 'src/shared/content/adhkar.json'), 'utf8'))
  assert.ok(Array.isArray(adhkar.categories) && adhkar.categories.length >= 6)
  const totalItems = adhkar.categories.reduce((acc, c) => acc + c.items.length, 0)
  assert.ok(totalItems >= 60, `expected >= 60 adhkar items, got ${totalItems}`)
  for (const cat of adhkar.categories) {
    for (const item of cat.items) {
      assert.ok(item.id && item.text.length > 5 && item.repeat >= 1)
    }
  }
})
