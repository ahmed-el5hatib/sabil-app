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
import { extractArchiveId, parseArchiveAudioMetadata } from '../src/shared/archive.ts'
import { parseEpubBytes, parsePlainTextBook, stripHtmlToText } from '../src/shared/ebooks.ts'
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

test('multi-book library-core indexes hadith books with Arabic chapter titles and resolves deduplicated pool tafsir cleanly', () => {
  assert.equal(LIBRARY_CATALOG.length, 10)
  // قصص الأنبياء is prose: it is a book, not a hadith collection or a tafsir.
  const qisas = LIBRARY_CATALOG.find((entry) => entry.id === 'qisas-anbiya')
  assert.equal(qisas?.kind, 'book')
  const indexed = indexHadithFile('riyad-salihin', {
    title: 'رياض الصالحين',
    chapters: { '1': 'كتاب الإخلاص' },
    hadiths: [
      { n: 1, book: 1, text: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ' },
      { n: 2, book: 1, text: 'الدِّينُ النَّصِيحَةُ' }
    ]
  })
  assert.equal(indexed.info.count, 2)
  assert.equal(indexed.chapters[1], 'كتاب الإخلاص')
  const hRes = searchHadithIndex(indexed, 'النصيحة')
  assert.equal(hRes.total, 1)
  assert.equal(hRes.hits[0].n, 2)
  assert.equal(hRes.hits[0].chapterTitle, 'كتاب الإخلاص')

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

test('archive.ts extracts Archive.org audio courses and series.json includes Ma La Yasa al-Muslim Jahluhu courses', () => {
  assert.equal(extractArchiveId('https://archive.org/details/sawi-ma-la-yasa3-mus-jahloh'), 'sawi-ma-la-yasa3-mus-jahloh')
  const eps = parseArchiveAudioMetadata('sawi-ma-la-yasa3-mus-jahloh', {
    files: [
      { name: '002.mp3', title: '02 أركان الإيمان', length: '1150.6', source: 'original' },
      { name: '001.mp3', title: '01 مقدمة', length: '18:10', source: 'original' },
      { name: '001_64kb.mp3', title: 'dup', length: '18:10', source: 'derivative' }
    ]
  })
  assert.equal(eps.length, 2)
  assert.equal(eps[0].title, '01 مقدمة')
  assert.equal(eps[0].durationSeconds, 1090)
  assert.equal(eps[0].audioUrl, 'https://archive.org/download/sawi-ma-la-yasa3-mus-jahloh/001.mp3')
  assert.equal(eps[1].durationSeconds, 1151)

  const seriesJson = JSON.parse(fs.readFileSync(path.join(root, 'src/shared/content/series.json'), 'utf8'))
  const shelves = curatedShelves(seriesJson.series)
  const essentials = shelves.find((s) => s.id === 'essentials')
  assert.ok(essentials && essentials.items.some((s) => s.archiveId === 'sawi-ma-la-yasa3-mus-jahloh'))
})

test('ebooks.ts paginates Arabic plain text and parses a valid stored EPUB archive cleanly', async () => {
  const txt = parsePlainTextBook('الفقرة الأولى في العقيدة.\n\nالفقرة الثانية في العبادات.', 'ما لا يسع المسلم جهله.txt')
  assert.equal(txt.title, 'ما لا يسع المسلم جهله')
  assert.equal(txt.pages.length, 1)
  assert.ok(txt.pages[0].text.includes('العقيدة'))

  const stripped = stripHtmlToText('<html><body><h1>باب الإخلاص</h1><p>إنما الأعمال بالنيات</p></body></html>')
  assert.equal(stripped.heading, 'باب الإخلاص')
  assert.ok(stripped.text.includes('إنما الأعمال بالنيات'))

  // Build a minimal valid STORED (method=0) ZIP/EPUB in memory to verify parseEpubBytes end-to-end
  function makeZip(entries) {
    const enc = new TextEncoder()
    const locals = []
    const centrals = []
    let offset = 0
    for (const [name, content] of entries) {
      const nameB = enc.encode(name)
      const dataB = enc.encode(content)
      const lh = new Uint8Array(30 + nameB.length + dataB.length)
      const lv = new DataView(lh.buffer)
      lv.setUint32(0, 0x04034b50, true)
      lv.setUint16(4, 20, true)
      lv.setUint16(8, 0, true)
      lv.setUint32(18, dataB.length, true)
      lv.setUint32(22, dataB.length, true)
      lv.setUint16(26, nameB.length, true)
      lh.set(nameB, 30)
      lh.set(dataB, 30 + nameB.length)
      locals.push(lh)

      const ch = new Uint8Array(46 + nameB.length)
      const cv = new DataView(ch.buffer)
      cv.setUint32(0, 0x02014b50, true)
      cv.setUint16(6, 20, true)
      cv.setUint16(10, 0, true)
      cv.setUint32(20, dataB.length, true)
      cv.setUint32(24, dataB.length, true)
      cv.setUint16(28, nameB.length, true)
      cv.setUint32(42, offset, true)
      ch.set(nameB, 46)
      centrals.push(ch)
      offset += lh.length
    }
    const cdSize = centrals.reduce((s, a) => s + a.length, 0)
    const eocd = new Uint8Array(22)
    const ev = new DataView(eocd.buffer)
    ev.setUint32(0, 0x06054b50, true)
    ev.setUint16(8, entries.length, true)
    ev.setUint16(10, entries.length, true)
    ev.setUint32(12, cdSize, true)
    ev.setUint32(16, offset, true)
    const out = new Uint8Array(offset + cdSize + 22)
    let p = 0
    for (const a of [...locals, ...centrals, eocd]) { out.set(a, p); p += a.length }
    return out
  }

  const epub = makeZip([
    ['META-INF/container.xml', '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'],
    ['OEBPS/content.opf', '<package><metadata><dc:title>كتاب تجريبي</dc:title><dc:creator>مؤلف</dc:creator></metadata><manifest><item id="c1" href="ch1.xhtml"/></manifest><spine><itemref idref="c1"/></spine></package>'],
    ['OEBPS/ch1.xhtml', '<html><body><h1>الفصل الأول</h1><p>هذا نص عربي تجريبي لقراءة الكتب الأوفلاين في سبيل.</p></body></html>']
  ])
  const parsed = await parseEpubBytes(epub, 'fallback.epub')
  assert.equal(parsed.title, 'كتاب تجريبي')
  assert.equal(parsed.author, 'مؤلف')
  assert.equal(parsed.chapters[0].title, 'الفصل الأول')
  assert.ok(parsed.pages[0].text.includes('نص عربي تجريبي'))
})

test('an unplaced lesson falls back to the episode number in its title', async () => {
  const { episodeNumber } = await import('../src/shared/lessons-order.ts')
  assert.equal(episodeNumber('الحلقة ١٢ — الصبر'), 12)
  assert.equal(episodeNumber('درس (7) في العقيدة'), 7)
  assert.equal(episodeNumber('3 - مقدمة'), 3)
  assert.equal(episodeNumber('خطبة بلا رقم'), null)
})

test('the post-prayer adhkar window opens right after a prayer and closes after three hours', async () => {
  const { postPrayerWindow } = await import('../src/shared/prayer.ts')
  const schedule = { fajr: 320, sunrise: 380, dhuhr: 720, asr: 890, maghrib: 1010, isha: 1140 }
  const at = (h, m) => new Date(2026, 11, 18, h, m)
  assert.equal(postPrayerWindow(at(14, 55), schedule)?.key, 'asr')
  assert.equal(postPrayerWindow(at(15, 0), schedule)?.minutesAgo, 10)
  assert.equal(postPrayerWindow(at(18, 30), schedule)?.key, 'maghrib')
  assert.equal(postPrayerWindow(at(23, 0), schedule), null) // أكثر من تلات ساعات بعد العشاء
  assert.equal(postPrayerWindow(at(5, 40), schedule)?.key, 'fajr') // الشروق مش صلاة
  assert.equal(postPrayerWindow(at(4, 0), schedule), null) // قبل الفجر
})

test('Hijri follows Umm al-Qura on today, a month boundary, and another month', async () => {
  const { toHijriDate } = await import('../src/shared/hijri.ts')
  // ١٨ ديسمبر ٢٠٢٦ = ٩ رجب ١٤٤٨ (أم القرى، مطابق لـaladhan وhijri-gregorian وcalendar.pk)
  const today = toHijriDate(new Date(2026, 11, 18))
  assert.deepEqual([today.year, today.month, today.day], [1448, 7, 9])
  // بداية شعبان
  const shaban = toHijriDate(new Date(2027, 0, 9))
  assert.deepEqual([shaban.year, shaban.month, shaban.day], [1448, 8, 1])
  // بداية رمضان
  const ramadan = toHijriDate(new Date(2027, 1, 8))
  assert.deepEqual([ramadan.year, ramadan.month, ramadan.day], [1448, 9, 1])
  // آخر يوم في جمادى الآخرة، اليوم اللي قبل بداية رجب
  const eve = toHijriDate(new Date(2026, 11, 9))
  assert.deepEqual([eve.year, eve.month, eve.day], [1448, 6, 29])
})

test('history reads the existing records and never counts a day that has none', async () => {
  const { buildHistory, summariseHistory, dayHasRecord } = await import('../src/shared/history.ts')
  const worship = {
    version: 1,
    prefs: {},
    days: {
      '2026-12-17': {
        fard: { fajr: 'jamaah', dhuhr: 'ontime', asr: 'late', maghrib: 'ontime', isha: 'missed' },
        sunnah: ['rawatib', 'witr'],
        fasted: true
      },
      '2026-12-15': {
        fard: { fajr: 'ontime', dhuhr: 'ontime', asr: 'ontime', maghrib: 'ontime', isha: 'ontime' },
        sunnah: [],
        fasted: false
      }
    },
    qadaQueue: [{ id: 'q1', dateKey: '2026-12-17', prayer: 'isha', createdAt: 1 }]
  }
  const activity = {
    version: 1,
    dailyPageGoal: 4,
    days: { '2026-12-17': { pages: [1, 2, 3], adhkarDone: 4, tasbih: 40, listenSeconds: 600 } }
  }
  const wirdDays = { '2026-12-17': ['a', 'b', 'c'], '2026-12-14': ['a'] }
  const now = new Date(2026, 11, 18)

  // ١٦ و١٤ ديسمبر مالهمش سجل خالص
  assert.equal(dayHasRecord('2026-12-16', worship, activity, wirdDays), false)
  const days = buildHistory(worship, activity, wirdDays, now, 7)
  assert.deepEqual(days.map((d) => d.dateKey), ['2026-12-17', '2026-12-15', '2026-12-14'])

  const day = days[0]
  assert.equal(day.fardDone, 4) // جماعة + في وقتها + متأخرة + في وقتها، والفايتة مش داخلة
  assert.equal(day.missed, 1)
  assert.equal(day.jamaah, 1)
  assert.equal(day.pages, 3)
  assert.equal(day.wirdDone, 3)
  assert.equal(day.fasted, true)

  const summary = summariseHistory(days, worship.qadaQueue.length)
  assert.equal(summary.recordedDays, 3)
  assert.equal(summary.fardMarked, 10) // ٥ + ٥، واليوم اللي فيه ورد بس مش داخل
  assert.equal(summary.fardDone, 9)
  assert.equal(summary.onTimeRate, 80) // ٨ في وقتها/جماعة من ١٠
  assert.equal(summary.qadaPending, 1)
  assert.equal(summary.wirdFullDays, 1)
})

test('a backup carries the stores kept in the window, so a reset can be undone', async () => {
  const { buildBackupPayload, parseBackupJson } = await import('../src/shared/backup.ts')
  const payload = buildBackupPayload({
    settings: { theme: 'warm' },
    local: {
      'sabil.worship.v1': JSON.stringify({ days: { '2026-12-18': { fard: { fajr: 'jamaah' } } } }),
      'sabil.activity.v1': JSON.stringify({ days: {} })
    }
  })
  const parsed = parseBackupJson(JSON.stringify(payload))
  assert.equal(parsed.ok, true)
  const local = parsed.backup.data.local
  assert.ok(local && typeof local === 'object')
  assert.ok('sabil.worship.v1' in local)
  assert.equal(JSON.parse(local['sabil.worship.v1']).days['2026-12-18'].fard.fajr, 'jamaah')
})

test('the adhkar counter is per section, so morning progress does not mark the evening', async () => {
  const { readAdhkarCount, writeAdhkarCount } = await import('../src/shared/adhkar-log.ts')
  let counts = {}
  counts = writeAdhkarCount(counts, 'morning', '1-1', 1)
  assert.equal(readAdhkarCount(counts, 'morning', '1-1'), 1)
  // نفس الذكر في المساء لسه ما اتقالش
  assert.equal(readAdhkarCount(counts, 'evening', '1-1'), 0)
  // سجل قديم بالمعرّف لوحده بيتقرا كأنه صباح
  assert.equal(readAdhkarCount({ '1-5': 3 }, 'morning', '1-5'), 3)
  assert.equal(readAdhkarCount({ '1-5': 3 }, 'evening', '1-5'), 0)
})

test('stripping tashkeel removes the marks and keeps every letter', async () => {
  const { stripTashkeel } = await import('../src/shared/arabic.ts')
  const withMarks = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'
  const bare = stripTashkeel(withMarks)
  assert.equal(bare, 'بسم ٱلله ٱلرحمن ٱلرحيم')
  // مابيغيّرش حرف ولا بيلمس الأرقام
  assert.equal(stripTashkeel('سُورَةُ ٢'), 'سورة ٢')
  assert.equal(stripTashkeel(''), '')
})

test('waqf marks split without touching a single letter', async () => {
  const { splitWaqfMarks, hasWaqfMark } = await import('../src/shared/waqf.ts')
  const ayah = 'قَالُوا۟ سُبْحَٰنَكَ ۖ لَا عِلْمَ لَنَآ ۚ'
  const parts = splitWaqfMarks(ayah)
  // نفس النص بالظبط لما نلزق الأجزاء تاني
  assert.equal(parts.map((p) => p.text).join(''), ayah)
  assert.equal(parts.filter((p) => p.mark).length, 2)
  assert.equal(hasWaqfMark(ayah), true)
  assert.equal(hasWaqfMark('قَالُوا۟ سُبْحَٰنَكَ'), false)
  assert.deepEqual(splitWaqfMarks(''), [])
})

test('tashkeel off still keeps the waqf marks', async () => {
  const { stripTashkeel, stripTashkeelKeepingWaqf } = await import('../src/shared/arabic.ts')
  const ayah = 'قَالُوا۟ سُبْحَٰنَكَ ۖ لَا عِلْمَ لَنَآ ۚ'
  // القديم: بيشيل الوقف كمان
  assert.equal(stripTashkeel(ayah).includes('\u06D6'), false)
  // الجديد: حركات بتشيل، ووقف بيفضل
  const kept = stripTashkeelKeepingWaqf(ayah)
  assert.equal(kept.includes('\u06D6'), true)
  assert.equal(kept.includes('\u06DA'), true)
  assert.equal(kept, 'قالوا سبحنك ۖ لا علم لنآ ۚ')
})
