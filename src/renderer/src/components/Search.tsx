import { useEffect, useMemo, useRef, useState } from 'react'
import adhkarData from '../../../shared/content/adhkar.json'
import names99Data from '../../../shared/content/names99.json'
import { highlightSegments } from '../../../shared/library-core'
import { loadLessonNotes, type LessonNote } from '../../../shared/lesson-notes'
import type { Channel, DuaCategory, SeriesEntry } from '../../../shared/types'
import { normaliseArabic } from '../lib/arabic'
import { arabicError, clockTime, count, countPhrase, pageNumber, toArabicDigits } from '../lib/format'
import { Ltr, Num } from './Num'
import type { Track } from './Player'

const EPISODE_FORMS = { one: 'حلقة واحدة', two: 'حلقتان', few: 'حلقات', many: 'حلقة' }

const NAMES_99 = (names99Data as { names: Array<{ n: number; name: string; meaning: string }> }).names ?? []

/**
 * الأذكار مسطّحة عشان البحث الشامل يشملها.
 *
 * البحث كان بيدوّر في السلاسل والدروس والفوائد والقنوات والسور والآيات وأسماء الله
 * والأدعية، والأذكار — اللي هي نص كبير من التطبيق — مش موجودة خالص. اللي بيدوّر
 * «آية الكرسي» مكانش بيلاقيها.
 */
interface AdhkarHit {
  key: string
  text: string
  ref: string
  category: string
}

const ADHKAR_ITEMS: AdhkarHit[] = (
  (adhkarData as { categories?: Array<{ id: string; title: string; items?: Array<{ id: string; text: string; ref?: string }> }> })
    .categories ?? []
).flatMap((category) =>
  (category.items ?? []).map((item) => ({
    key: `z-${category.id}-${item.id}`,
    text: item.text,
    ref: item.ref ?? '',
    category: category.title
  }))
)

interface LessonHit {
  videoId: string
  title: string
  channel: string
  durationSeconds: number | null
}

interface SuraHit {
  n: number
  name: string
  page: number
}

interface AyahHit {
  number: number
  sura: number
  aya: number
  text: string
  page: number
}

interface Props {
  channels: Channel[]
  duas: DuaCategory[]
  audioOnly?: boolean
  onClose: () => void
  onPlay: (track: Track) => void
  onPlayQueue?: (tracks: Track[], at?: number) => void
  onOpenChannel: (id: string) => void
  onOpenPage: (page: number) => void
  onOpenDuas: (categoryId?: string) => void
  onOpenAdhkari: () => void
}

type SearchRow = { key: string; label: string; sub: React.ReactNode; isAyah?: boolean; run: () => void }
type Group = { title: string; rows: SearchRow[] }

export default function Search({
  channels,
  duas,
  audioOnly = true,
  onClose,
  onPlay,
  onPlayQueue,
  onOpenChannel,
  onOpenPage,
  onOpenDuas,
  onOpenAdhkari
}: Props): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [lessons, setLessons] = useState<LessonHit[]>([])
  const [seriesList, setSeriesList] = useState<SeriesEntry[]>([])
  const [suras, setSuras] = useState<SuraHit[]>([])
  const [ayahs, setAyahs] = useState<AyahHit[]>([])
  const [notes] = useState<LessonNote[]>(() => loadLessonNotes())
  const [error, setError] = useState<string | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
    void (async () => {
      try {
        const [idx, suraList, seriesPayload] = await Promise.all([
          window.sabil.lessonsIndex() as Promise<LessonHit[]>,
          window.sabil.suraPages() as Promise<SuraHit[]>,
          window.sabil.series() as Promise<{ series: SeriesEntry[] }>
        ])
        setLessons(idx ?? [])
        setSuras(suraList ?? [])
        setSeriesList(seriesPayload?.series ?? [])
      } catch (err) {
        setError(arabicError(String(err)))
      }
    })()
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    const needle = query.trim()
    if (normaliseArabic(needle).length < 2) {
      setAyahs([])
      return
    }
    let alive = true
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const result = (await window.sabil.mushafSearch(needle)) as { matches: AyahHit[] }
          if (alive) {
            setAyahs(result.matches ?? [])
            setError(null)
          }
        } catch (err) {
          if (alive) {
            setAyahs([])
            setError(arabicError(String(err)))
          }
        }
      })()
    }, 180)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query])

  const groups = useMemo<Group[]>(() => {
    const needle = normaliseArabic(query)
    if (!needle) return []

    const rank = (text: string): number => {
      const value = normaliseArabic(text)
      if (value === needle) return 0
      if (value.startsWith(needle)) return 1
      return 2
    }

    const kind: 'audio' | 'video' = audioOnly ? 'audio' : 'video'

    const seriesRows: SearchRow[] = seriesList
      .filter(
        (entry) =>
          Boolean(entry.playlistId || entry.rssUrl || entry.archiveId) &&
          (normaliseArabic(entry.title).includes(needle) ||
            normaliseArabic(entry.author).includes(needle) ||
            normaliseArabic(entry.category).includes(needle))
      )
      .sort((a, b) => rank(a.title) - rank(b.title))
      .slice(0, 6)
      .map((entry) => ({
        key: `sr-${entry.playlistId ?? entry.rssUrl ?? entry.archiveId ?? entry.title}`,
        label: entry.title,
        sub: (
          <>
            {entry.author} · {countPhrase(entry.episodes, EPISODE_FORMS)}
            {entry.rssUrl || entry.archiveId ? ' · صوت مباشر' : ''}
          </>
        ),
        run: () => {
          if (entry.archiveId && typeof window.sabil.archiveLessons === 'function') {
            void window.sabil
              .archiveLessons(entry.archiveId, Math.max(60, entry.episodes || 150))
              .then((eps) => {
                if (!eps || eps.length === 0) return
                const tracks: Track[] = eps.map((ep) => ({
                  videoId: ep.videoId,
                  audioUrl: ep.audioUrl ?? ep.url,
                  title: ep.title,
                  channel: entry.author,
                  durationSeconds: ep.durationSeconds,
                  kind: 'audio'
                }))
                if (onPlayQueue) onPlayQueue(tracks, 0)
                else onPlay(tracks[0])
              })
              .catch(() => undefined)
            return
          }
          if (entry.rssUrl && typeof window.sabil.rssLessons === 'function') {
            void window.sabil
              .rssLessons(entry.rssUrl, 80)
              .then((eps) => {
                if (!eps || eps.length === 0) return
                const tracks: Track[] = eps.map((ep) => ({
                  videoId: ep.videoId,
                  audioUrl: ep.audioUrl ?? ep.url,
                  title: ep.title,
                  channel: entry.author,
                  durationSeconds: ep.durationSeconds,
                  kind: 'audio'
                }))
                if (onPlayQueue) onPlayQueue(tracks, 0)
                else onPlay(tracks[0])
              })
              .catch(() => undefined)
            return
          }
          if (!entry.playlistId) return
          const track: Track = {
            videoId: entry.firstVideoId || `pl:${entry.playlistId}`,
            playlistId: entry.playlistId,
            title: entry.title,
            channel: entry.author,
            durationSeconds: null,
            kind
          }
          if (onPlayQueue) onPlayQueue([track], 0)
          else onPlay(track)
        }
      }))

    const lessonRows: SearchRow[] = lessons
      .filter((entry) => normaliseArabic(entry.title).includes(needle) || normaliseArabic(entry.channel).includes(needle))
      .sort((a, b) => rank(a.title) - rank(b.title) || a.title.length - b.title.length)
      .slice(0, 8)
      .map((entry) => ({
        key: `l-${entry.videoId}`,
        label: entry.title,
        sub: entry.channel,
        run: () =>
          onPlay({
            videoId: entry.videoId,
            title: entry.title,
            channel: entry.channel,
            durationSeconds: entry.durationSeconds ?? 0,
            kind
          })
      }))

    const channelRows: SearchRow[] = channels
      .filter(
        (entry) =>
          normaliseArabic(entry.name).includes(needle) ||
          (entry.person ? normaliseArabic(entry.person).includes(needle) : false)
      )
      .sort((a, b) => rank(a.name) - rank(b.name))
      .slice(0, 6)
      .map((entry) => ({
        key: `c-${entry.id}`,
        label: entry.name,
        sub: entry.person && entry.person !== entry.name ? entry.person : 'بودكاست وقناة',
        run: () => onOpenChannel(entry.id)
      }))

    const suraRows: SearchRow[] = suras
      .filter((entry) => normaliseArabic(entry.name).includes(needle))
      .sort((a, b) => rank(a.name) - rank(b.name))
      .slice(0, 6)
      .map((entry) => ({
        key: `s-${entry.n}`,
        label: `سورة ${entry.name}`,
        sub: (
          <>
            صفحة <Num>{pageNumber(entry.page)}</Num>
          </>
        ),
        run: () => onOpenPage(entry.page)
      }))

    const duaRows: SearchRow[] = []
    for (const category of duas) {
      for (const item of category.items) {
        if (!normaliseArabic(item.text).includes(needle)) continue
        duaRows.push({
          key: `d-${category.id}-${duaRows.length}`,
          label: item.text.slice(0, 90),
          sub: category.title,
          run: () => onOpenDuas(category.id)
        })
        if (duaRows.length >= 5) break
      }
      if (duaRows.length >= 5) break
    }

    const ayahRows: SearchRow[] = ayahs.slice(0, 6).map((entry) => ({
      key: `a-${entry.number}`,
      label: entry.text.slice(0, 90),
      isAyah: true,
      sub: (
        <>
          صفحة <Num>{pageNumber(entry.page)}</Num>
        </>
      ),
      run: () => onOpenPage(entry.page)
    }))

    const noteRows: SearchRow[] = notes
      .filter(
        (entry) =>
          normaliseArabic(entry.text).includes(needle) ||
          normaliseArabic(entry.title).includes(needle) ||
          (entry.channel ? normaliseArabic(entry.channel).includes(needle) : false)
      )
      .slice(0, 5)
      .map((entry) => ({
        key: `ln-${entry.id}`,
        label: entry.text.slice(0, 90),
        sub: (
          <>
            {entry.title} · <Num>{clockTime(entry.seconds)}</Num>
          </>
        ),
        run: () =>
          onPlay({
            videoId: entry.videoId,
            playlistId: entry.playlistId ?? null,
            audioUrl: entry.audioUrl ?? null,
            startSeconds: entry.seconds,
            title: entry.title,
            channel: entry.channel,
            durationSeconds: null,
            kind: entry.audioUrl ? 'audio' : kind
          })
      }))

    const nameRows: SearchRow[] = NAMES_99.filter(
      (entry) => normaliseArabic(entry.name).includes(needle) || normaliseArabic(entry.meaning).includes(needle)
    )
      .slice(0, 4)
      .map((entry) => ({
        key: `nm-${entry.n}`,
        label: `${entry.name} — ${entry.meaning.slice(0, 72)}`,
        sub: (
          <>
            أسماء الله الحسنى · رقم <Num>{toArabicDigits(entry.n)}</Num>
          </>
        ),
        run: () => onOpenDuas()
      }))

    const adhkarRows: SearchRow[] = ADHKAR_ITEMS.filter(
      (entry) => normaliseArabic(entry.text).includes(needle) || normaliseArabic(entry.category).includes(needle)
    )
      .slice(0, 5)
      .map((entry) => ({
        key: entry.key,
        label: entry.text.slice(0, 90),
        sub: entry.category,
        run: () => onOpenAdhkari()
      }))

    const out: Group[] = [
      { title: 'سلاسل', rows: seriesRows },
      { title: 'دروس', rows: lessonRows },
      { title: 'فوائدي', rows: noteRows },
      { title: 'قنوات', rows: channelRows },
      { title: 'سور', rows: suraRows },
      { title: 'آيات', rows: ayahRows },
      { title: 'أسماء الله الحسنى', rows: nameRows },
      { title: 'أذكار', rows: adhkarRows },
      { title: 'أدعية', rows: duaRows }
    ]
    return out.filter((group) => group.rows.length > 0)
  }, [query, seriesList, lessons, notes, channels, suras, ayahs, duas, audioOnly, onPlay, onPlayQueue, onOpenChannel, onOpenPage, onOpenDuas, onOpenAdhkari])

  const rowsFlat = useMemo(() => groups.flatMap((group) => group.rows), [groups])
  const total = rowsFlat.length

  // كل بحث جديد يبدأ من أول نتيجة، عشان Enter تفتح اللي المستخدم شايفه فوق.
  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    const row = rowsFlat[activeIndex]
    if (!row) return
    const node = document.querySelector(`.search-results li[data-key="${row.key}"]`)
    node?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, rowsFlat])

  return (
    <div className="search-backdrop" onClick={onClose}>
      <div className="search-panel" onClick={(event) => event.stopPropagation()}>
        <div className="search-field">
          <svg className="search-field-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <line x1="15.4" y1="15.4" x2="20.5" y2="20.5" />
          </svg>
          <input
            ref={inputRef}
            className="search-input"
            value={query}
            placeholder="دوّر في السلاسل والدروس وفوائدك والسور والآيات وأسماء الله والأذكار والأدعية"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                if (rowsFlat.length === 0) return
                event.preventDefault()
                const step = event.key === 'ArrowDown' ? 1 : -1
                setActiveIndex((current) => Math.min(rowsFlat.length - 1, Math.max(0, current + step)))
                return
              }
              if (event.key === 'Enter') {
                const row = rowsFlat[activeIndex]
                if (!row) return
                event.preventDefault()
                row.run()
                onClose()
              }
            }}
          />
        </div>
        {error ? <p className="notice error" style={{ margin: '8px 14px' }}>{error}</p> : null}
        <div className="search-results">
          {query.trim() === '' ? (
            <p className="search-hint muted small">
              اختصار <Ltr>Ctrl+K</Ltr> بيفتح البحث من أي مكان، والأسهم بتتنقل بين النتايج و<Ltr>Enter</Ltr>{' '}
              بتفتح اللي مختاره، ومفتاح <Ltr>Esc</Ltr> بيقفله.
            </p>
          ) : total === 0 ? (
            <p className="muted small">مفيش نتايج لـ «{query.trim()}».</p>
          ) : (
            groups
              .filter((group) => group.rows.length > 0)
              .map((group) => (
                <section key={group.title} className="search-group">
                  <h3 className="search-group-head">
                    <span>{group.title}</span>
                    <span className="muted small">
                      <Num>{count(group.rows.length)}</Num>
                    </span>
                  </h3>
                  <ul>
                    {group.rows.map((row) => (
                      <li
                        key={row.key}
                        data-key={row.key}
                        className={row.key === rowsFlat[activeIndex]?.key ? 'active' : undefined}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            row.run()
                            onClose()
                          }}
                        >
                          <span className={row.isAyah ? 'search-label search-ayah' : 'search-label'}>
                            {highlightSegments(row.label, query).map((part, partIndex) =>
                              part.match ? (
                                <mark key={partIndex} className="library-hit">
                                  {part.text}
                                </mark>
                              ) : (
                                <span key={partIndex}>{part.text}</span>
                              )
                            )}
                          </span>
                          <span className="muted small">{row.sub}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))
          )}
        </div>
      </div>
    </div>
  )
}
