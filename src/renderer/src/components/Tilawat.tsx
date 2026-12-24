import { useMemo, useState } from 'react'
import recitersData from '../../../shared/content/reciters.json'
import suraNames from '../../../shared/content/sura-names.json'
import { searchReciters } from '../lib/reciter-search'
import { countPhrase, SURAH_FORMS } from '../../../shared/numerals'
import { toArabicDigits } from '../lib/format'
import { Num } from './Num'
import type { Track } from './Player'

interface Reciter {
  id: string
  name: string
  rewaya: string
  style: string
  ayahBase: string | null
  surahBase: string | null
  suras: number
  /** نمط أسماء ملفات السور عند المصدر: plain معناها 1.mp3 مش 001.mp3. */
  surahPattern?: string
  /** إسناد المصدر اللي شروطه بتطلب ذكره، ورابطه. */
  credit?: string
  creditUrl?: string
  /** false معناها شروط المصدر ما بتسمحش بحفظ الملفات. */
  downloadAllowed?: boolean
  fileOverrides?: Record<string, string>
  /** قارئ بمختارات: مش مصحف كامل، عنده tracks بس. */
  partial?: boolean
  tracks?: Array<{ sura: number; file: string }>
}

const RECITERS = (recitersData as unknown as { reciters: Reciter[] }).reciters
const SURAS = suraNames as unknown as Array<{ n: number; name: string; ayahs?: number }>

/**
 * التلاوات — القرآن مسموعًا، بقارئ تختاره.
 *
 * Its own tab, because listening to a reciter is a different act from reading
 * the mushaf and different from the live radio. The files are mp3quran's own
 * CDN, one sura per file, and nothing is bundled.
 */
export default function Tilawat({ onPlay }: { onPlay: (track: Track) => void }): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [reciterId, setReciterId] = useState<string | null>(null)

  const reciter = RECITERS.find((entry) => entry.id === reciterId) ?? null

  const filtered = useMemo(() => searchReciters(RECITERS, query), [query])

  const playSura = (sura: number): void => {
    if (!reciter?.surahBase) return
    const track = reciter.tracks?.find((entry) => entry.sura === sura)
    // بعض المصادر بتسمّي الملفات بدون تصفير (1.mp3) — البيانات بتقول النمط
    const fallback = reciter.surahPattern === 'plain' ? String(sura) : String(sura).padStart(3, '0')
    const file = `${reciter.surahBase}${track?.file ?? reciter.fileOverrides?.[String(sura)] ?? fallback}.mp3`
    const name = SURAS.find((entry) => entry.n === sura)?.name ?? String(sura)
    onPlay({
      videoId: `recite:${reciter.id}:${sura}`,
      audioUrl: file,
      title: `سورة ${name}`,
      channel: reciter.name,
      durationSeconds: null,
      kind: 'audio'
    })
  }

  return (
    <section className="page tilawat">
      <header className="page-head">
        <div>
          <h1 className="display">التلاوات</h1>
          <p className="muted">
            اختار قارئ، واضغط على السورة تسمعها. <Num>{toArabicDigits(RECITERS.length)}</Num> قارئًا برواياتهم،
            والتلاوات بتتسمع من mp3quran.net وقت التشغيل.
          </p>
        </div>
      </header>

      <div className="library-search">
        <input
          type="text"
          className="search-input"
          value={query}
          placeholder="دوّر باسم القارئ أو الرواية"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {reciter ? (
        <>
          <div className="library-bar">
            <button type="button" className="link" onClick={() => setReciterId(null)}>
              كل القرّاء
            </button>
            <span className="muted small">
              {reciter.name} · {reciter.rewaya}
            </span>
          </div>
          <div className="tilawat-suras">
            {(reciter.tracks?.length
              ? reciter.tracks.map((track) => ({
                  n: track.sura,
                  name: SURAS.find((sura) => sura.n === track.sura)?.name ?? String(track.sura)
                }))
              : SURAS
            ).map((entry) => (
              <button key={entry.n} type="button" className="library-book" onClick={() => playSura(entry.n)}>
                <span>{entry.name}</span>
                <span className="muted small">سورة {toArabicDigits(entry.n)}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="tilawat-reciters">
          {filtered.map((entry) => (
            <div key={entry.id} className="tilawat-reciter-row">
            <button type="button" className="library-book" onClick={() => setReciterId(entry.id)}>
              <span>{entry.name}</span>
              <span className="muted small">
                {entry.partial
                  ? `مختارات · ${countPhrase(entry.suras, SURAH_FORMS)}`
                  : `${[entry.rewaya, entry.style].filter(Boolean).join(' · ')} · ${countPhrase(entry.suras, SURAH_FORMS)}`}
              </span>
            </button>
            {entry.credit ? (
              <a
                className="muted small reciter-credit"
                href={entry.creditUrl}
                rel="noreferrer noopener"
                title="مصدر البث — شروطه بتطلب ذكر المصدر"
                onClick={(event) => {
                  event.preventDefault()
                  void window.sabil.openExternal?.(entry.creditUrl ?? '')
                }}
              >
                {entry.credit}
              </a>
            ) : null}
            {entry.downloadAllowed === false ? (
              <span className="muted small" title="شروط المصدر ما بتسمحش بحفظ الملفات">
                بث فقط
              </span>
            ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
