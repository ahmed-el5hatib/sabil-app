import { useEffect, useMemo, useState } from 'react'
import type { Lesson, WirdDay } from '../../../shared/types'
import type { Track } from './Player'
import { arabicError, countWords, humanDuration, toArabicDigits } from '../lib/format'

interface SeriesEntry {
  title: string
  author: string
  channelId: string
  channelName?: string
  playlistId: string
  episodes: number
  category: string
  kind: 'podcast' | 'videos'
}

interface Props {
  wird: WirdDay | null
  onOpenWird: () => void
  onPlay: (track: Track) => void
}

/**
 * The landing screen: something to listen to, and the daily habit on top of it.
 *
 * Lessons come first, because that is what he opens the app for. The wird keeps
 * its place as a card that shows how far he got today and opens the full screen.
 */
export default function Landing({ wird, onOpenWird, onPlay }: Props): React.JSX.Element {
  const [series, setSeries] = useState<SeriesEntry[]>([])
  const [category, setCategory] = useState<string | null>('تفسير')
  const [person, setPerson] = useState<string | null>(null)
  const [openSeries, setOpenSeries] = useState<SeriesEntry | null>(null)
  const [fresh, setFresh] = useState<Array<{ videoId: string; title: string; channel: string; durationSeconds: number | null }>>([])
  const [episodes, setEpisodes] = useState<Lesson[]>([])
  const [seriesNote, setSeriesNote] = useState<string | null>(null)
  const [loadingSeries, setLoadingSeries] = useState(false)

  /**
   * A series opens here, in the app, as a list of its lessons.
   *
   * It used to hand the playlist to the browser, which is exactly what he
   * asked not to happen: the app is where he listens.
   */
  const showSeries = async (entry: SeriesEntry): Promise<void> => {
    setOpenSeries(entry)
    setEpisodes([])
    setSeriesNote(null)
    setLoadingSeries(true)
    try {
      const list = (await window.sabil.seriesLessons(entry.playlistId, Math.max(60, entry.episodes))) as Lesson[]
      setEpisodes(list ?? [])
      if (!list || list.length === 0) setSeriesNote('السلسلة دي مفيهاش حلقات ظاهرة دلوقتي.')
    } catch (error) {
      setSeriesNote(arabicError(error instanceof Error ? error.message : String(error)))
    } finally {
      setLoadingSeries(false)
    }
  }
  const [done, setDone] = useState(0)
  const [streak, setStreak] = useState(0)

  useEffect(() => {
    void (async () => {
      const data = (await window.sabil.series()) as { series: SeriesEntry[] }
      setSeries(data.series ?? [])
    })()
  }, [])

  // What arrived on his channels since he last looked. The list is short on
  // purpose: it is a prompt to listen, not an archive.
  useEffect(() => {
    void (async () => {
      try {
        const list = (await window.sabil.newLessons()) as Array<{
          videoId: string
          title: string
          channel: string
          durationSeconds: number | null
        }>
        setFresh((list ?? []).slice(0, 5))
      } catch {
        setFresh([])
      }
    })()
  }, [])

  useEffect(() => {
    void (async () => {
      if (!wird) return
      const log = (await window.sabil.wirdLog()) as { days: Record<string, string[]>; streak: number }
      setDone((log.days[wird.dateKey] ?? []).length)
      setStreak(log.streak ?? 0)
    })()
  }, [wird])

  /** Categories in the order they should be read, each with its series count. */
  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const entry of series) counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1)
    const order = ['تفسير', 'تجويد', 'حديث', 'عقيدة', 'فقه', 'سيرة', 'تزكية', 'بودكاست', 'تلاوات', 'دروس عامة']
    return [...counts.entries()]
      .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
      .map(([name, total]) => ({ name, total }))
  }, [series])

  /** The teachers in the chosen category, so the screen is never one man's shelf. */
  const people = useMemo(() => {
    const inCategory = category ? series.filter((entry) => entry.category === category) : series
    const totals = new Map<string, number>()
    for (const entry of inCategory) totals.set(entry.author, (totals.get(entry.author) ?? 0) + 1)
    return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([name, total]) => ({ name, total }))
  }, [series, category])

  /** One group per teacher, so a category reads as people and their series. */
  const groups = useMemo(() => {
    const list = (category ? series.filter((entry) => entry.category === category) : series).filter(
      (entry) => person === null || entry.author === person
    )
    const byAuthor = new Map<string, SeriesEntry[]>()
    for (const entry of list) {
      const author = entry.author || 'غير معروف'
      byAuthor.set(author, [...(byAuthor.get(author) ?? []), entry])
    }
    return [...byAuthor.entries()]
      .map(([author, items]) => ({
        author,
        items: items.sort((a, b) => b.episodes - a.episodes)
      }))
      .sort((a, b) => b.items.length - a.items.length)
  }, [series, category, person])

  return (
    <section className="page landing">
      {wird ? (
        <article className="card wird-card compact">
          <div className="wird-line">
            <div>
              <h2 className="card-title">ورد اليوم</h2>
              <p className="muted small">
                {done === 0 ? 'لسه ما بدأتش' : `خلصت ${countWords(done)} من ثلاثة`}
                {streak > 0 ? ` · ${streak === 1 ? 'يوم واحد' : `${countWords(streak)} أيام`} ورا بعض` : ''}
              </p>
            </div>
            <button type="button" className="ghost-button small" onClick={onOpenWird}>
              افتح الورد
            </button>
          </div>
        </article>
      ) : null}

      {fresh.length > 0 ? (
        <article className="card fresh-card">
          <div className="fresh-head">
            <h2 className="card-title">جديد من القنوات</h2>
            <button
              type="button"
              className="ghost-button small"
              onClick={() => {
                void window.sabil.newLessonsSeen()
                setFresh([])
              }}
            >
              شفتهم
            </button>
          </div>
          <ul className="fresh-list">
            {fresh.map((lesson) => (
              <li key={lesson.videoId}>
                <button
                  type="button"
                  className="fresh-title"
                  onClick={() =>
                    onPlay({
                      videoId: lesson.videoId,
                      title: lesson.title,
                      channel: lesson.channel,
                      durationSeconds: lesson.durationSeconds,
                      kind: 'video'
                    })
                  }
                >
                  {lesson.title}
                </button>
                <span className="series-meta">
                  {lesson.channel}
                  {lesson.durationSeconds ? ` · ${humanDuration(lesson.durationSeconds)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </article>
      ) : null}

      <div className="landing-cats">
        <button
          type="button"
          className={`chip${category === null ? ' active' : ''}`}
          onClick={() => {
            setCategory(null)
            setPerson(null)
          }}
        >
          الكل
        </button>
        {categories.map((entry) => (
          <button
            key={entry.name}
            type="button"
            className={`chip${category === entry.name ? ' active' : ''}`}
            onClick={() => {
              setCategory(entry.name)
              setPerson(null)
            }}
          >
            {entry.name}
            <span className="chip-count">{toArabicDigits(entry.total)}</span>
          </button>
        ))}
      </div>

      {people.length > 1 ? (
        <div className="landing-people">
          <button
            type="button"
            className={`person-chip${person === null ? ' active' : ''}`}
            onClick={() => setPerson(null)}
          >
            الكل
          </button>
          {people.map((entry) => (
            <button
              key={entry.name}
              type="button"
              className={`person-chip${person === entry.name ? ' active' : ''}`}
              onClick={() => setPerson(entry.name)}
            >
              {entry.name}
            </button>
          ))}
        </div>
      ) : null}

      <div className="landing-series">
        {groups.length === 0 ? (
          <p className="muted small">مفيش دروس في القسم ده لسه.</p>
        ) : (
          groups.map((group) => (
            <section key={group.author} className="series-group">
              <h3 className="series-author">
                {group.author}
                <span className="series-author-count">{toArabicDigits(group.items.length)} سلاسل</span>
              </h3>
              <ul className="series-list">
                {group.items.map((entry) => (
                  <li key={entry.playlistId || entry.title} className="series-row">
                    <button
                      type="button"
                      className="series-title"
                      onClick={() => void showSeries(entry)}
                    >
                      {entry.title}
                    </button>
                    <span className="series-meta">
                      {toArabicDigits(entry.episodes)} حلقة
                      {category === null ? ` · ${entry.category}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      {openSeries ? (
        <div className="series-sheet" role="dialog" aria-label={openSeries.title}>
          <div className="series-sheet-head">
            <div>
              <h3 className="series-sheet-title">{openSeries.title}</h3>
              <p className="muted small">
                {openSeries.author}
                {openSeries.episodes ? ` · ${toArabicDigits(openSeries.episodes)} حلقة` : ''}
              </p>
            </div>
            <button type="button" className="ghost-button small" onClick={() => setOpenSeries(null)}>
              اقفل
            </button>
          </div>

          {loadingSeries ? <p className="muted small">بنجيب الحلقات…</p> : null}
          {seriesNote ? <p className="muted small">{seriesNote}</p> : null}

          <ul className="series-sheet-list">
            {episodes.map((lesson) => (
              <li key={lesson.videoId}>
                <button
                  type="button"
                  className="lesson-title"
                  onClick={() =>
                    onPlay({
                      videoId: lesson.videoId,
                      title: lesson.title,
                      channel: openSeries.author,
                      durationSeconds: lesson.durationSeconds,
                      kind: 'video'
                    })
                  }
                >
                  {lesson.title}
                </button>
                <span className="series-meta">{humanDuration(lesson.durationSeconds)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
