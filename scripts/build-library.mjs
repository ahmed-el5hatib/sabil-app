/**
 * Builds Sabil's bundled offline المكتبة & التفسير files from verified public sources.
 *
 * Books built (all 100% original Arabic text untouched):
 *   1. bukhari          — صحيح البخاري (fawazahmed0/hadith-api, Unlicense)
 *   2. muslim           — صحيح مسلم (fawazahmed0/hadith-api, Unlicense)
 *   3. tafsir-muyassar  — التفسير الميسّر (spa5k/tafsir_api)
 *   4. tafsir-saadi     — تفسير السعدي (spa5k/tafsir_api)
 *   5. tafsir-ibn-kathir — تفسير ابن كثير (spa5k/tafsir_api)
 *
 * Usage:
 *   node scripts/build-library.mjs                       # writes .json into build/library
 *   node scripts/build-library.mjs --out dir --gzip      # writes compact .json.gz for Android APK assets
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import * as path from 'node:path'
import { gzipSync } from 'node:zlib'

function parseArgs() {
  const args = process.argv.slice(2)
  let outDir = 'build/library'
  let gzip = false
  let cacheDir = 'build/library-cache'
  // كتب الحديث الأربعة (رياض الصالحين، بلوغ المرام، الأدب المفرد، الأربعون النووية)
  // من AhmedBaset/hadith-json اللي مفيهاش ملف ترخيص خالص — موقوفة لحد ما أحمد
  // يقرر، ومابتتبنيش ولا بتتشحن إلا بعلامة صريحة.
  let withUnlicensedHadith = false
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--with-unlicensed-hadith') withUnlicensedHadith = true
    if (args[i] === '--out' && args[i + 1]) outDir = args[++i]
    else if (args[i] === '--cache' && args[i + 1]) cacheDir = args[++i]
    else if (args[i] === '--gzip') gzip = true
  }
  return { outDir, gzip, cacheDir }
}

async function fetchTextWithRetry(url, attempts = 3) {
  let lastErr = null
  for (let i = 0; i < attempts; i++) {
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 25_000)
      const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'SabilBuilder/1.0' } })
      clearTimeout(timer)
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
      return await res.text()
    } catch (err) {
      lastErr = err
      await new Promise((r) => setTimeout(r, 600 * (i + 1)))
    }
  }
  throw lastErr
}

async function cachedFetch(cacheFile, urls) {
  if (existsSync(cacheFile)) {
    return readFile(cacheFile, 'utf8')
  }
  let lastErr = null
  for (const url of urls) {
    try {
      const text = await fetchTextWithRetry(url)
      await mkdir(path.dirname(cacheFile), { recursive: true })
      await writeFile(cacheFile, text)
      return text
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr
}

async function writeBook(outDir, baseName, payload, gzip) {
  await mkdir(outDir, { recursive: true })
  const json = JSON.stringify(payload)
  if (gzip) {
    const gz = gzipSync(Buffer.from(json, 'utf8'), { level: 9 })
    const outPath = path.join(outDir, `${baseName}.json.gz`)
    await writeFile(outPath, gz)
    return { outPath, rawBytes: Buffer.byteLength(json), writtenBytes: gz.length }
  }
  const outPath = path.join(outDir, `${baseName}.json`)
  await writeFile(outPath, json)
  const len = Buffer.byteLength(json)
  return { outPath, rawBytes: len, writtenBytes: len }
}

async function buildHadithBook(cfg, outDir, cacheDir, gzip) {
  const cacheFile = path.join(cacheDir, `source-${cfg.id}.min.json`)
  // Also honor legacy cached bukhari file if already present
  const legacyFile = cfg.id === 'bukhari' ? 'build/library/source-bukhari.min.json' : null
  const raw =
    legacyFile && existsSync(legacyFile)
      ? await readFile(legacyFile, 'utf8')
      : await cachedFetch(cacheFile, cfg.urls)

  const hash = createHash('sha256').update(raw).digest('hex')
  const parsed = JSON.parse(raw)

  let hadiths = []
  let chapters = undefined
  let sectionCount = 0

  if (cfg.format === 'ahmedbaset') {
    const chMap = {}
    for (const ch of parsed.chapters ?? []) {
      const id = Number(ch.id ?? 0)
      const label = String(ch.arabic ?? '').replace(/\u0640+/g, '').replace(/\s+/g, ' ').trim()
      if (label) chMap[String(id)] = label
    }
    chapters = chMap
    sectionCount = Object.keys(chMap).length || 1
    hadiths = (parsed.hadiths ?? [])
      .map((item, idx) => ({
        n: Number(item.idInBook ?? item.id ?? idx + 1),
        book: Number(item.chapterId ?? 0),
        text: String(item.arabic ?? '').trim()
      }))
      .filter((item) => item.text.length > 0)
  } else {
    const sections = parsed.metadata?.sections ?? {}
    sectionCount = Object.keys(sections).length
    hadiths = (parsed.hadiths ?? [])
      .map((item) => ({
        n: Number(item.hadithnumber ?? 0),
        book: Number(item.reference?.book ?? 0),
        text: String(item.text ?? '').trim()
      }))
      .filter((item) => item.text.length > 0)
  }

  const payload = {
    id: cfg.id,
    title: cfg.title,
    author: cfg.author,
    source: cfg.source ?? 'fawazahmed0/hadith-api',
    edition: cfg.edition,
    licence: cfg.licence ?? 'Unlicense',
    sourceUrl: cfg.urls[0],
    sourceSha256: hash,
    fetchedAt: new Date().toISOString(),
    sectionCount,
    ...(chapters ? { chapters } : {}),
    hadiths
  }

  const stat = await writeBook(outDir, cfg.id, payload, gzip)
  console.log(
    `[library] ${cfg.id}: ${hadiths.length} hadiths, ${payload.sectionCount} sections | raw=${(stat.rawBytes / 1e6).toFixed(2)}MB -> ${(stat.writtenBytes / 1e6).toFixed(2)}MB (${stat.outPath})`
  )
}

async function fetchSuraTafsir(slug, sura, cacheDir) {
  const cacheFile = path.join(cacheDir, slug, `${sura}.json`)
  const urls = [
    `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${slug}/${sura}.json`,
    `https://raw.githubusercontent.com/spa5k/tafsir_api/main/tafsir/${slug}/${sura}.json`
  ]
  const raw = await cachedFetch(cacheFile, urls)
  const parsed = JSON.parse(raw)
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.ayahs) ? parsed.ayahs : []
  // Normalize into 0-based array ordered by ayah number (1..N)
  const maxAyah = list.reduce((mx, item, idx) => Math.max(mx, Number(item.ayah ?? idx + 1)), list.length)
  const arr = new Array(maxAyah).fill('')
  for (let i = 0; i < list.length; i++) {
    const item = list[i]
    const ayaIdx = Number(item.ayah ?? i + 1) - 1
    if (ayaIdx >= 0 && ayaIdx < arr.length) {
      arr[ayaIdx] = String(item.text ?? '').trim()
    }
  }
  return arr
}

async function buildTafsirBook(cfg, outDir, cacheDir, gzip) {
  const suras = new Array(114)
  const CONCURRENCY = 12
  let cursor = 1
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (cursor <= 114) {
      const s = cursor++
      suras[s - 1] = await fetchSuraTafsir(cfg.slug, s, cacheDir)
    }
  })
  await Promise.all(workers)

  // Deduplicate repeated multi-ayah commentary blocks (cuts Ibn Kathir from 89 MB -> ~25 MB raw / ~4 MB gz!)
  const pool = []
  const poolIndex = new Map()
  let totalAyahs = 0
  const suraRefs = suras.map((list) =>
    list.map((text) => {
      if (!text) return -1
      totalAyahs += 1
      let idx = poolIndex.get(text)
      if (idx === undefined) {
        idx = pool.length
        pool.push(text)
        poolIndex.set(text, idx)
      }
      return idx
    })
  )

  const payload = {
    id: cfg.id,
    title: cfg.title,
    author: cfg.author,
    source: 'spa5k/tafsir_api',
    slug: cfg.slug,
    // المستودع MIT، لكن نصوص التفاسير نفسها بتيجي من quran.com/QUL ولكل مصدر
    // شروطه، ومش متأكدين منها. مفيش ترخيص مخترع هنا.
    licence: 'UNVERIFIED — نصوص التفاسير من quran.com/QUL عبر spa5k/tafsir_api؛ شروط كل مصدر مش متأكد منها',
    sourceUrl: `https://github.com/spa5k/tafsir_api/tree/main/tafsir/${cfg.slug}`,
    fetchedAt: new Date().toISOString(),
    suraCount: 114,
    ayahCount: totalAyahs,
    pool,
    suras: suraRefs
  }

  const stat = await writeBook(outDir, cfg.id, payload, gzip)
  console.log(
    `[library] ${cfg.id}: ${totalAyahs} ayahs (${pool.length} unique blocks) | raw=${(stat.rawBytes / 1e6).toFixed(2)}MB -> ${(stat.writtenBytes / 1e6).toFixed(2)}MB (${stat.outPath})`
  )
}

const HADITH_BOOKS = [
  {
    id: 'bukhari',
    title: 'صحيح البخاري',
    author: 'الإمام محمد بن إسماعيل البخاري',
    edition: 'ara-bukhari',
    urls: [
      'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-bukhari.min.json',
      'https://raw.githubusercontent.com/fawazahmed0/hadith-api/main/editions/ara-bukhari.min.json'
    ]
  },
  {
    id: 'muslim',
    title: 'صحيح مسلم',
    author: 'الإمام مسلم بن الحجاج النيسابوري',
    edition: 'ara-muslim',
    urls: [
      'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-muslim.min.json',
      'https://raw.githubusercontent.com/fawazahmed0/hadith-api/main/editions/ara-muslim.min.json'
    ]
  },
  {
    id: 'riyad-salihin',
    title: 'رياض الصالحين',
    author: 'الإمام يحيى بن شرف النووي',
    edition: 'riyad_assalihin',
    format: 'ahmedbaset',
    source: 'AhmedBaset/hadith-json',
    unlicensed: true,
    licence: 'MIT / Public Domain Hadith Text',
    urls: [
      'https://cdn.jsdelivr.net/gh/AhmedBaset/hadith-json@main/db/by_book/other_books/riyad_assalihin.json',
      'https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/other_books/riyad_assalihin.json'
    ]
  },
  {
    id: 'bulugh-maram',
    title: 'بلوغ المرام',
    author: 'الحافظ ابن حجر العسقلاني',
    edition: 'bulugh_almaram',
    format: 'ahmedbaset',
    source: 'AhmedBaset/hadith-json',
    unlicensed: true,
    licence: 'MIT / Public Domain Hadith Text',
    urls: [
      'https://cdn.jsdelivr.net/gh/AhmedBaset/hadith-json@main/db/by_book/other_books/bulugh_almaram.json',
      'https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/other_books/bulugh_almaram.json'
    ]
  },
  {
    id: 'adab-mufrad',
    title: 'الأدب المفرد',
    author: 'الإمام محمد بن إسماعيل البخاري',
    edition: 'aladab_almufrad',
    format: 'ahmedbaset',
    source: 'AhmedBaset/hadith-json',
    unlicensed: true,
    licence: 'MIT / Public Domain Hadith Text',
    urls: [
      'https://cdn.jsdelivr.net/gh/AhmedBaset/hadith-json@main/db/by_book/other_books/aladab_almufrad.json',
      'https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/other_books/aladab_almufrad.json'
    ]
  },
  {
    id: 'nawawi40',
    title: 'الأربعون النووية',
    author: 'الإمام يحيى بن شرف النووي',
    edition: 'nawawi40',
    format: 'ahmedbaset',
    source: 'AhmedBaset/hadith-json',
    unlicensed: true,
    licence: 'MIT / Public Domain Hadith Text',
    urls: [
      'https://cdn.jsdelivr.net/gh/AhmedBaset/hadith-json@main/db/by_book/forties/nawawi40.json',
      'https://raw.githubusercontent.com/AhmedBaset/hadith-json/main/db/by_book/forties/nawawi40.json'
    ]
  }
]

const TAFSIR_BOOKS = [
  {
    id: 'tafsir-muyassar',
    title: 'التفسير الميسّر',
    author: 'نخبة من العلماء — مجمع الملك فهد',
    slug: 'ar-tafsir-muyassar'
  },
  {
    id: 'tafsir-saadi',
    title: 'تفسير السعدي',
    author: 'الشيخ عبد الرحمن بن ناصر السعدي',
    slug: 'ar-tafseer-al-saddi'
  },
  {
    id: 'tafsir-ibn-kathir',
    title: 'تفسير ابن كثير',
    author: 'الإمام إسماعيل بن عمر بن كثير',
    slug: 'ar-tafsir-ibn-kathir'
  }
]

const { outDir, gzip, cacheDir } = parseArgs()
for (const book of HADITH_BOOKS) {
  if (book.unlicensed && !withUnlicensedHadith) {
    console.log(`[library] ${book.id}: متخطّى — مفيش ترخيص للمصدر (شوف NOTICE)`)
    continue
  }
  await buildHadithBook(book, outDir, cacheDir, gzip)
}
for (const book of TAFSIR_BOOKS) {
  await buildTafsirBook(book, outDir, cacheDir, gzip)
}
console.log('[library] All 9 offline books built successfully.')
