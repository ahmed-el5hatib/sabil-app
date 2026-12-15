/**
 * Generates src/shared/content/sura-names.json from quran.json so lightweight
 * screens (recitations, lists) do not have to parse all 6,236 ayahs.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const quranPath = resolve(here, '../src/shared/content/quran.json')
const outPath = resolve(here, '../src/shared/content/sura-names.json')

const quran = JSON.parse(await readFile(quranPath, 'utf8'))
const list = quran.suras.map((s) => ({ n: s.n, name: s.name, ayahs: s.ayahs }))
await writeFile(outPath, `${JSON.stringify(list, null, 2)}\n`, 'utf8')
console.log(`sura-names.json: ${list.length} suras`)
