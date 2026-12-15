import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { groupReciters, pageOfAyah } from '../../../shared/mushaf'
import type { RecitationEdition } from '../../../shared/types'
import { arabicError, clockTime, count, countSentence, pageNumber, toArabicDigits } from '../lib/format'
import { Ltr, Num } from './Num'

interface Sura {
  n: number
  name: string
  ayahs: number
  start: number
  type: string
}

interface PageAyah {
  number: number
  sura: number
  aya: number
  text: string
}

interface PageData {
  page: number
  juzNumber?: number
  juzLabel: string
  ayahs: PageAyah[]
  headers: Array<{ sura: number; name: string; firstAyah: number }>
  lastPage: number
  bookmarks: number[]
}

interface Meta {
  suras: Sura[]
  juzs: Array<{ n: number; start: number }>
  pages: Array<{ n: number; start: number }>
  pageCount: number
  source: { text: string; meta: string; url: string }
}

interface Match {
  number: number
  sura: number
  aya: number
  text: string
  page: number
}

const PAGE_LINES = 15

function marker(n: number): string {
  return `\u06DD${toArabicDigits(n)}`
}

function PageView({ data }: { data: PageData }): React.JSX.Element {
  const box = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState(22)

  useEffect(() => {
    const element = box.current
    if (!element) return
    const fit = (): void => {
      const available = element.clientHeight
      if (!available) return
      const fill = available / PAGE_LINES / 2.05
      let candidate = Math.min(34, fill * 2.2)
      element.style.fontSize = `${candidate}px`
      while (element.scrollHeight > available + 1 && candidate > 12) {
        candidate -= 0.5
        element.style.fontSize = `${candidate}px`
      }
      setSize(candidate)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [data.page])

  const blocks = useMemo(() => {
    const out: Array<{ kind: 'sura'; name: string } | { kind: 'ayah'; item: PageAyah; head: string; tail: string }> = []
    const headerAt = new Map<number, string>()
    for (const header of data.headers) headerAt.set(header.firstAyah, header.name)
    for (const item of data.ayahs) {
      const name = headerAt.get(item.number)
      if (name) out.push({ kind: 'sura', name })
      const cut = item.text.lastIndexOf(' ')
      const head = cut > 0 ? `${item.text.slice(0, cut)} ` : ''
      const tail = cut > 0 ? item.text.slice(cut + 1) : item.text
      out.push({ kind: 'ayah', item, head, tail })
    }
    return out
  }, [data])

  return (
    <div className="mushaf-sheet">
      <div className="mushaf-frame">
        <span className="mushaf-margin">{toArabicDigits(data.juzLabel)}</span>
        <div className="mushaf-page" ref={box} style={{ fontSize: `${size}px` }}>
          {blocks.map((block, index) =>
            block.kind === 'sura' ? (
              <div className="mushaf-sura" key={`s-${index}`}>
                {block.name}
              </div>
            ) : (
              <span className="mushaf-ayah" key={`a-${block.item.number}`} data-ayah={block.item.number} data-aya={block.item.aya}>
                {block.head}
                <span className="nowrap">
                  {block.tail}
                  <span className="mushaf-marker" data-marker={block.item.number}>
                    {marker(block.item.aya)}
                  </span>
                </span>{' '}
              </span>
            )
          )}
        </div>
        <div className="mushaf-foot">
          <Num>{pageNumber(data.page)}</Num>
        </div>
      </div>
    </div>
  )
}

export default function Mushaf({
  settings,
  onSettings,
  startPage
}: {
  settings: { favouriteReciters?: string[] } | null
  onSettings: (patch: { favouriteReciters: string[] }) => void
  startPage?: number | null
}): React.JSX.Element {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [data, setData] = useState<PageData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [mode, setMode] = useState<'page' | 'ayah'>('page')
  const [index, setIndex] = useState<'sura' | 'juz' | 'page' | null>(null)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [reciters, setReciters] = useState<RecitationEdition[]>([])
  const [reciter, setReciter] = useState<string | null>(null)
  const [files, setFiles] = useState<string[]>([])
  const [audioIndex, setAudioIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [reciting, setReciting] = useState(false)
  const [reciteNote, setReciteNote] = useState<string | null>(null)
  const [downloaded, setDownloaded] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const [pos, setPos] = useState(0)
  const [dur, setDur] = useState(0)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const next = (await window.sabil.mushafMeta()) as Meta
        if (!alive) return
        setMeta(next)
        const first = (await window.sabil.mushafPage(1)) as PageData
        if (!alive) return
        const forced = Number(window.sabil.startPage ?? 0)
        setPage(forced > 0 ? forced : first.lastPage || 1)
      } catch (err) {
        if (alive) setLoadError(arabicError(String(err)))
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (startPage && startPage > 0) setPage(startPage)
  }, [startPage])

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const next = (await window.sabil.mushafPage(page)) as PageData
        if (!alive) return
        setData(next)
        void window.sabil.mushafOpen(page).catch(() => undefined)
      } catch (err) {
        if (alive) setLoadError(arabicError(String(err)))
      }
    })()
    return () => {
      alive = false
    }
  }, [page])

  const pageOf = useCallback(
    (ayahIndex: number): number => {
      if (!meta || !Number.isFinite(ayahIndex)) return 1
      return pageOfAyah(meta.pages, ayahIndex)
    },
    [meta]
  )

  const go = useCallback(
    (target: number) => {
      setPage(Math.max(1, Math.min(meta?.pageCount ?? 604, target)))
    },
    [meta]
  )

  const search = async (): Promise<void> => {
    try {
      const result = (await window.sabil.mushafSearch(query)) as { matches: Match[] }
      setMatches(result.matches)
      setIndex(null)
    } catch (err) {
      setReciteNote(arabicError(String(err)))
    }
  }

  useEffect(() => {
    void (async () => {
      try {
        const seed = (await window.sabil.reciters()) as { reciters: RecitationEdition[] }
        setReciters(seed.reciters ?? [])
      } catch {
        // non-blocking
      }
    })()
  }, [])

  useEffect(() => {
    if (reciter || reciters.length === 0) return
    const favourite = reciters.find((entry) => (settings?.favouriteReciters ?? []).includes(entry.id))
    const minshawi = reciters.find(
      (entry) => entry.name === 'محمد صديق المنشاوي' && entry.ayahBase && entry.style.includes('مرتل')
    )
    setReciter((favourite ?? minshawi ?? reciters[0]).id)
  }, [reciter, reciters, settings?.favouriteReciters])

  const openSura = data?.headers[0]?.sura ?? data?.ayahs[0]?.sura ?? null
  const suraInfo = meta && openSura ? meta.suras.find((sura) => sura.n === openSura) ?? null : null
  const suraName = suraInfo?.name ?? null
  const chosen = reciters.find((entry) => entry.id === reciter) ?? null
  const favourites = settings?.favouriteReciters ?? []

  // Keep `downloaded` accurate whenever the open sura or chosen reciter changes.
  useEffect(() => {
    if (!reciter || !suraInfo) {
      setDownloaded(false)
      return
    }
    let alive = true
    void (async () => {
      try {
        const plan = (await window.sabil.recitePlan(reciter, suraInfo.n, suraInfo.ayahs)) as { local: boolean }
        if (alive) setDownloaded(Boolean(plan?.local))
      } catch {
        if (alive) setDownloaded(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [reciter, suraInfo])

  const groups = useMemo(() => groupReciters(reciters, favourites, pickerQuery), [reciters, favourites, pickerQuery])

  useEffect(() => {
    if (!pickerOpen) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPickerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pickerOpen])

  const toggleFavourite = (id: string): void => {
    const next = favourites.includes(id) ? favourites.filter((entry) => entry !== id) : [...favourites, id]
    onSettings({ favouriteReciters: next })
  }

  const compareReciters = useMemo(
    () =>
      reciters
        .filter((entry) => Boolean(entry.ayahBase))
        .slice()
        .sort((a, b) => {
          const rank = (id: string): number => (id === reciter ? 0 : favourites.includes(id) ? 1 : 2)
          return rank(a.id) - rank(b.id) || a.name.localeCompare(b.name, 'ar')
        }),
    [reciters, reciter, favourites]
  )

  const startRecite = async (): Promise<void> => {
    if (!reciter || !suraInfo) return
    setReciting(true)
    setReciteNote(null)
    try {
      const plan = (await window.sabil.recitePlan(reciter, suraInfo.n, suraInfo.ayahs)) as {
        kind: 'ayah' | 'surah'
        files: string[]
        local: boolean
      }
      if (!plan.local && !navigator.onLine) {
        setReciteNote('مفيش اتصال بالإنترنت. نزّل السورة وقت ما يكون فيه نت وهتشتغل أوفلاين.')
        setPlaying(false)
        return
      }
      setFiles(plan.files)
      setAudioIndex(0)
      setPos(0)
      setDur(0)
      setDownloaded(plan.local)
      setPlaying(true)
    } catch (error) {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
      setPlaying(false)
    } finally {
      setReciting(false)
    }
  }

  const stopRecite = (): void => {
    setPlaying(false)
    setFiles([])
    setAudioIndex(0)
    setPos(0)
    setDur(0)
  }

  const skipBy = (delta: number): void => {
    const element = audioRef.current
    if (!element) return
    const target = element.currentTime + delta
    if (target < 0) {
      if (audioIndex > 0) setAudioIndex(audioIndex - 1)
      else element.currentTime = 0
      return
    }
    if (Number.isFinite(element.duration) && target > element.duration) {
      if (audioIndex + 1 < files.length) setAudioIndex(audioIndex + 1)
      else element.currentTime = element.duration
      return
    }
    element.currentTime = target
  }

  const switchReciter = async (id: string): Promise<void> => {
    if (!suraInfo || id === reciter) return
    const keep = audioIndex
    const wasPlaying = playing
    setReciter(id)
    setReciteNote(null)
    try {
      const plan = (await window.sabil.recitePlan(id, suraInfo.n, suraInfo.ayahs)) as {
        kind: 'ayah' | 'surah'
        files: string[]
        local: boolean
      }
      setFiles(plan.files)
      setAudioIndex(Math.min(keep, Math.max(0, plan.files.length - 1)))
      setDownloaded(plan.local)
      setPlaying(wasPlaying)
    } catch (error) {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
    }
  }

  const downloadRecite = async (): Promise<void> => {
    if (!reciter || !suraInfo) return
    setReciting(true)
    setReciteNote('بينزّل السورة…')
    try {
      const result = (await window.sabil.reciteDownload(reciter, suraInfo.n, suraInfo.ayahs)) as {
        files: number
        kind: 'ayah' | 'surah'
      }
      setDownloaded(true)
      setReciteNote(
        result.kind === 'ayah'
          ? `اتنزّلت السورة (${count(result.files, true)} آية). هتشتغل من غير إنترنت.`
          : 'اتنزّلت السورة. هتشتغل من غير إنترنت.'
      )
    } catch (error) {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
    } finally {
      setReciting(false)
    }
  }

  useEffect(() => {
    const element = audioRef.current
    if (!element) return
    if (!playing || files.length === 0) {
      element.pause()
      return
    }
    if (element.getAttribute('src') !== files[audioIndex]) element.setAttribute('src', files[audioIndex])
    void element.play().catch((error: unknown) => {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
      setPlaying(false)
    })
  }, [playing, files, audioIndex])

  if (loadError) {
    return (
      <section className="page">
        <p className="notice error">{loadError}</p>
      </section>
    )
  }

  if (!meta || !data) {
    return (
      <section className="page">
        <p className="muted">بيتجهّز…</p>
      </section>
    )
  }

  const [totalRecitersLabel, ayahRecitersLabel] = countSentence([
    { value: reciters.length, feminine: true },
    { value: reciters.filter((entry) => entry.ayahBase).length, feminine: true }
  ])

  return (
    <section className="page mushaf">
      <div className="recite-bar">
        <span className="recite-label">تلاوة</span>
        <button type="button" className="reciter-current" onClick={() => setPickerOpen(true)}>
          <span>{chosen ? chosen.name : 'اختار قارئ'}</span>
          {chosen ? <span className="muted small">{[chosen.rewaya, chosen.style].filter(Boolean).join(' · ')}</span> : null}
          <span className="muted small">{chosen && !chosen.ayahBase ? 'سورة كاملة' : chosen ? 'آية آية' : ''}</span>
        </button>
        {files.length > 0 && compareReciters.length > 1 ? (
          <div className="recite-compare" role="group" aria-label="نفس الآية بصوت قارئ تاني">
            {compareReciters.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`compare-chip${entry.id === reciter ? ' active' : ''}`}
                title={`${entry.name} — ${entry.rewaya}`}
                onClick={() => void switchReciter(entry.id)}
              >
                {entry.name}
              </button>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          className="primary small"
          disabled={!reciter || reciting || !suraInfo}
          onClick={() => (playing ? stopRecite() : void startRecite())}
        >
          {playing ? 'وقف' : reciting ? 'بيجهّز…' : suraName ? `اسمع سورة ${suraName}` : 'اسمع السورة'}
        </button>
        <button
          type="button"
          className="ghost-button small"
          disabled={!reciter || reciting || downloaded}
          onClick={() => void downloadRecite()}
        >
          {downloaded ? 'محمّلة' : 'نزّلها'}
        </button>
        <audio
          ref={audioRef}
          onTimeUpdate={(event) => setPos(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => {
            setPos(0)
            setDur(event.currentTarget.duration || 0)
          }}
          onEnded={() => {
            if (audioIndex + 1 < files.length) setAudioIndex(audioIndex + 1)
            else setPlaying(false)
          }}
          onError={() => {
            setReciteNote('التلاوة مش راضية تشتغل. جرّب تاني أو نزّلها الأول.')
            setPlaying(false)
          }}
        />
        {files.length > 0 ? (
          <div className="recite-transport" role="group" aria-label="مشغل التلاوة">
            <button type="button" className="icon-button" onClick={() => setPlaying(!playing)} title={playing ? 'وقف' : 'شغّل'}>
              {playing ? '❚❚' : '▶'}
            </button>
            <button type="button" className="icon-button" onClick={() => skipBy(-15)} title="رجوع ١٥ ثانية">
              ↺<Num>{toArabicDigits(15)}</Num>
            </button>
            <button type="button" className="icon-button" onClick={() => skipBy(15)} title="تقدّم ١٥ ثانية">
              <Num>{toArabicDigits(15)}</Num>↻
            </button>
            <span className="muted small">
              <Num>{clockTime(pos)}</Num>
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, Math.floor(dur) || 1)}
              step={1}
              value={Math.min(pos, Math.floor(dur) || 1)}
              onChange={(event) => {
                const element = audioRef.current
                if (element) element.currentTime = Number(event.target.value)
              }}
              aria-label="موضع التلاوة"
            />
            <span className="muted small recite-remaining">
              باقي <Num>{clockTime(Math.max(0, dur - pos))}</Num>
            </span>
          </div>
        ) : null}
        <span className="muted small recite-note">
          {reciteNote ? (
            reciteNote
          ) : chosen ? (
            <>
              {[chosen.rewaya, chosen.style].filter(Boolean).join(' · ')}
              {chosen.ayahBase ? '' : ' — السورة كاملة، من غير تقسيم آيات'}
              {' · المصدر '}
              <Ltr>mp3quran.net</Ltr>
            </>
          ) : null}
          {playing && files.length > 1 ? (
            <>
              {' · الآية '}
              <Num>{pageNumber(audioIndex + 1)}</Num>
              {' من '}
              <Num>{pageNumber(files.length)}</Num>
            </>
          ) : null}
        </span>
      </div>

      {pickerOpen ? (
        <div className="sheet-backdrop" onClick={() => setPickerOpen(false)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-title-row">
              <h2 className="card-title">القرّاء</h2>
              <span className="muted small">
                <Num>{totalRecitersLabel}</Num> نسخة تلاوة، منها <Num>{ayahRecitersLabel}</Num> آية بآية
              </span>
              <button type="button" className="ghost-button small sheet-close" onClick={() => setPickerOpen(false)}>
                × إغلاق
              </button>
            </div>
            <div className="sheet-head">
              <input
                className="sheet-search"
                value={pickerQuery}
                autoFocus
                placeholder="دوّر باسم القارئ أو الرواية"
                onChange={(event) => setPickerQuery(event.target.value)}
              />
            </div>
            <div className="reciter-scroll">
              {groups.map((group) => (
                <section key={group.title} className="reciter-group">
                  <h3 className="reciter-group-head">
                    <span>{group.title}</span>
                    <span className="muted small">
                      <Num>{count(group.items.length)}</Num>
                    </span>
                  </h3>
                  <ul className="reciter-list">
                    {group.items.map((entry) => (
                      <li key={entry.id} className={entry.id === reciter ? 'active' : ''}>
                        <button type="button" className="star" onClick={() => toggleFavourite(entry.id)} aria-label="مفضّل">
                          {favourites.includes(entry.id) ? '★' : '☆'}
                        </button>
                        <button
                          type="button"
                          className="reciter-pick"
                          onClick={() => {
                            setReciter(entry.id)
                            stopRecite()
                            setReciteNote(null)
                            setPickerOpen(false)
                          }}
                        >
                          <span className="reciter-name">{entry.name}</span>
                          <span className="muted small">{[entry.rewaya, entry.style].filter(Boolean).join(' · ')}</span>
                        </button>
                        <span className={`badge ${entry.ayahBase ? 'ok' : 'soft'}`}>
                          {entry.ayahBase ? 'آية آية' : 'سورة كاملة'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {groups.length === 0 ? <p className="muted small">مفيش قارئ بالاسم ده.</p> : null}
            </div>
          </div>
        </div>
      ) : null}

      <header className="page-head">
        <div>
          <h1 className="display">المصحف</h1>
          <p className="muted">
            صفحة <Num>{pageNumber(page)}</Num> من <Num>{pageNumber(meta.pageCount)}</Num> · الصفحات على ترتيب مصحف المدينة، وتقسيم السطور جوه الصفحة من عندنا
          </p>
        </div>
        <div className="row">
          <div className="chips">
            <button type="button" className={`chip${mode === 'page' ? ' active' : ''}`} onClick={() => setMode('page')}>
              صفحة
            </button>
            <button type="button" className={`chip${mode === 'ayah' ? ' active' : ''}`} onClick={() => setMode('ayah')}>
              آية آية
            </button>
          </div>
        </div>
      </header>

      <div className="mushaf-bar">
        <div className="row">
          <button type="button" className="ghost-button small" onClick={() => setIndex(index === 'sura' ? null : 'sura')}>
            السور
          </button>
          <button type="button" className="ghost-button small" onClick={() => setIndex(index === 'juz' ? null : 'juz')}>
            الأجزاء
          </button>
          <button type="button" className="ghost-button small" onClick={() => setIndex(index === 'page' ? null : 'page')}>
            الصفحات
          </button>
        </div>
        <div className="row mushaf-search">
          <input
            className="input"
            value={query}
            placeholder="دوّر في القرآن"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void search()
            }}
          />
          <button type="button" className="ghost-button small" onClick={() => void search()}>
            دوّر
          </button>
        </div>
        <div className="row">
          <button
            type="button"
            className={`ghost-button small${data.bookmarks.includes(page) ? ' active' : ''}`}
            onClick={() =>
              void window.sabil
                .mushafBookmark(page)
                .then(() => window.sabil.mushafPage(page))
                .then((next) => setData(next as PageData))
                .catch((err) => setReciteNote(arabicError(String(err))))
            }
          >
            {data.bookmarks.includes(page) ? 'معلّم' : 'علّم الصفحة'}
          </button>
        </div>
      </div>

      {index === 'sura' ? (
        <div className="mushaf-index">
          {meta.suras.map((sura) => {
            const pageOfSura = pageOf(sura.start)
            return (
              <button
                key={sura.n}
                type="button"
                className="index-item"
                onClick={() => {
                  go(pageOfSura)
                  setIndex(null)
                }}
                title={`${count(sura.ayahs, true)} آية`}
              >
                <span>
                  <Num>{pageNumber(sura.n)}</Num>. {sura.name}
                </span>
                <span className="muted small">
                  ص <Num>{pageNumber(pageOfSura)}</Num>
                </span>
              </button>
            )
          })}
        </div>
      ) : null}

      {index === 'juz' ? (
        <div className="mushaf-index">
          {meta.juzs.map((juz) => (
            <button
              key={juz.n}
              type="button"
              className="index-item"
              onClick={() => {
                go(pageOf(juz.start))
                setIndex(null)
              }}
            >
              <span>
                الجزء <Num>{pageNumber(juz.n)}</Num>
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {index === 'page' ? (
        <div className="mushaf-index pages">
          {Array.from({ length: meta.pageCount }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              className={`index-page${n === page ? ' active' : ''}`}
              onClick={() => {
                go(n)
                setIndex(null)
              }}
            >
              <Num>{pageNumber(n)}</Num>
            </button>
          ))}
        </div>
      ) : null}

      {matches ? (
        <div className="mushaf-results">
          <div className="row">
            <span className="muted small">
              <Num>{count(matches.length, true)}</Num> نتيجة
            </span>
            <button type="button" className="link" onClick={() => setMatches(null)}>
              اقفل البحث
            </button>
          </div>
          {matches.map((match) => (
            <button
              key={match.number}
              type="button"
              className="result-item"
              onClick={() => {
                go(match.page)
                setMatches(null)
              }}
            >
              <span>{match.text}</span>
              <span className="muted small">
                صفحة <Num>{pageNumber(match.page)}</Num>
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {mode === 'page' ? (
        <PageView data={data} />
      ) : (
        <div className="mushaf-ayat">
          {data.ayahs.map((item) => (
            <div className="ayah-row" key={item.number}>
              <span className="ayah-text">{item.text}</span>
              <span className="muted small ayah-ref">
                {meta.suras[item.sura - 1]?.name} · <Num>{pageNumber(item.aya)}</Num>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="mushaf-nav">
        <button type="button" className="ghost-button" onClick={() => go(page - 1)} disabled={page <= 1}>
          الصفحة اللي قبل
        </button>
        <span className="muted small">
          <Num>{`${pageNumber(page)} / ${pageNumber(meta.pageCount)}`}</Num>
        </span>
        <button type="button" className="ghost-button" onClick={() => go(page + 1)} disabled={page >= meta.pageCount}>
          الصفحة اللي بعد
        </button>
      </div>
    </section>
  )
}
