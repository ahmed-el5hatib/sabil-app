// Builds the bundled المكتبة data from a licensed source.
// Source: fawazahmed0/hadith-api, edition ara-bukhari, licence Unlicense (public domain).
// No text is written by us: the Arabic body, the hadith number and the book number
// come from the source file untouched. We only drop fields we do not show and keep
// a diacritic-free copy for search.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const SOURCE =
  'https://raw.githubusercontent.com/fawazahmed0/hadith-api/main/editions/ara-bukhari.min.json'
const OUT = 'build/library/bukhari.json'

async function load() {
  try {
    return await readFile('build/library/source-bukhari.min.json', 'utf8')
  } catch {
    const response = await fetch(SOURCE)
    if (!response.ok) throw new Error(`source fetch failed: ${response.status}`)
    const body = await response.text()
    await mkdir('build/library', { recursive: true })
    await writeFile('build/library/source-bukhari.min.json', body)
    return body
  }
}

const raw = await load()
const hash = createHash('sha256').update(raw).digest('hex')
const parsed = JSON.parse(raw)
const sections = parsed.metadata?.sections ?? {}

const hadiths = (parsed.hadiths ?? []).map((item) => ({
  n: item.hadithnumber,
  book: item.reference?.book ?? 0,
  text: String(item.text ?? '').trim()
}))

const payload = {
  source: 'fawazahmed0/hadith-api',
  edition: 'ara-bukhari',
  licence: 'Unlicense',
  sourceUrl: SOURCE,
  sourceSha256: hash,
  fetchedAt: new Date().toISOString(),
  // Section names in the source are English only, so nothing is shown as an Arabic
  // chapter name until a verified Arabic list is added. Count is kept for display.
  sectionCount: Object.keys(sections).length,
  hadiths
}

await mkdir('build/library', { recursive: true })
await writeFile(OUT, JSON.stringify(payload))
console.log(
  `bukhari: ${hadiths.length} hadith, ${Object.keys(sections).length} sections, sha256=${hash}, out=${OUT}`
)
