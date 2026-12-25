import { useEffect, useMemo, useState } from 'react'
import { dailyIbadahNudges, toHijriDate } from '../../../shared/hijri'
import type { PlaylistItem } from '../../../shared/playlists'
import {
  cityTimeZoneFor,
  computeNightThirds,
  computePrayerScheduleForDate,
  computeQibla,
  nextPrayerInfo,
  PRAYER_CITIES,
  prayerRows
} from '../../../shared/prayer'
import type { Lesson, PlaybackPosition, SeriesEntry, Settings, WirdDay } from '../../../shared/types'
import { WIRD_ITEMS } from '../../../shared/wird'
import { arabicError, clockTime, count, countPhrase, countWords, humanDuration, toArabicDigits } from '../lib/format'
import DownloadDialog, { type DownloadChoice } from './DownloadDialog'
import SkeletonRows from './SkeletonRows'
import { Num } from './Num'
import type { Track } from './Player'
import Thumb from './Thumb'

const EPISODE_FORMS = { one: 'حلقة واحدة', two: 'حلقتان', few: 'حلقات', many: 'حلقة' }

interface Props {
  wird: WirdDay | null
  recent?: PlaybackPosition[]
  settings?: Settings
  favIds?: Set<string>
  onToggleFavorite?: (item: PlaylistItem) => void
  onSettings?: (patch: Partial<Settings>) => void
  onOpenWird: () => void
  onOpenAdhkari?: (category?: string) => void
  onOpenSalati?: (subTab?: 'tracker' | 'qibla' | 'report' | 'adhan') => void
  onOpenMushafPage?: (page: number) => void
  onOpenDuas?: () => void
  onPlay?: (track: Track) => void
  onPlayQueue?: (tracks: Track[], at?: number) => void
}

const RESUME_DISMISSED_KEY = 'sabil.home.resume-dismissed.v1'

function streakPhrase(days: number): string {
  if (days === 1) return 'يوم واحد'
  if (days === 2) return 'يومان'
  if (days <= 10) return `${countWords(days)} أيام`
  return `${countWords(days)} يومًا`
}

function seriesLabel(n: number): React.JSX.Element {
  if (n === 1) return <>سلسلة واحدة</>
  if (n === 2) return <>سلسلتان</>
  return (
    <>
      <Num>{count(n, true)}</Num> {n <= 10 ? 'سلاسل' : 'سلسلة'}
    </>
  )
}

function episodeLabel(n: number): React.JSX.Element {
  if (n === 1) return <>حلقة واحدة</>
  if (n === 2) return <>حلقتان</>
  return (
    <>
      <Num>{count(n, true)}</Num> {n <= 10 ? 'حلقات' : 'حلقة'}
    </>
  )
}

export default function Landing({
  wird,
  recent,
  settings,
  favIds,
  onToggleFavorite,
  onSettings,
  onOpenWird,
  onOpenAdhkari,
  onOpenSalati,
  onOpenMushafPage,
  onOpenDuas,
  onPlay,
  onPlayQueue
}: Props): React.JSX.Element {
  const [series, setSeries] = useState<SeriesEntry[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [category, setCategory] = useState<string | null>('تفسير')
  const [person, setPerson] = useState<string | null>(null)
  const [fresh, setFresh] = useState<Array<{ videoId: string; title: string; channel: string; durationSeconds: number | null }>>([])
  const [openSeries, setOpenSeries] = useState<SeriesEntry | null>(null)
  const [episodes, setEpisodes] = useState<Lesson[]>([])
  const [seriesNote, setSeriesNote] = useState<string | null>(null)
  const [loadingSeries, setLoadingSeries] = useState(false)
  const [playlists, setPlaylists] = useState<Array<{ id: string; name: string }>>([])
  const [addedFeedback, setAddedFeedback] = useState<Record<string, string>>({})
  const [downloading, setDownloading] = useState<{ url: string; videoId?: string; title: string; channel?: string; scope: 'single' | 'playlist' } | null>(null)
  const [done, setDone] = useState(0)
  const [streak, setStreak] = useState(0)
  const [now, setNow] = useState(() => new Date())
  const [prayerExpanded, setPrayerExpanded] = useState(false)
  // Where he stopped in the mushaf. Null means nothing saved (a fresh install),
  // and then there is no card at all.
  const [resume, setResume] = useState<{ page: number; suraName: string | null } | null>(null)
  const [resumeDismissed, setResumeDismissed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(RESUME_DISMISSED_KEY) === '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  // The reading position, read once when the home screen opens. A failure here
  // stays silent: no card is better than an error over a card he may not want.
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        if (typeof window.sabil.mushafResume !== 'function') return
        const saved = await window.sabil.mushafResume()
        if (!alive || !saved || !saved.page) return
        setResume({ page: saved.page, suraName: saved.suraName ?? null })
      } catch {
        if (alive) setResume(null)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const prayerSchedule = useMemo(() => computePrayerScheduleForDate(now, settings), [now, settings])
  const prayerCity = prayerSchedule.city
  const nextPrayer = useMemo(() => nextPrayerInfo(now, prayerSchedule), [now, prayerSchedule])
  const allPrayers = useMemo(() => prayerRows(prayerSchedule), [prayerSchedule])
  const qibla = useMemo(() => computeQibla(prayerCity), [prayerCity])
  const nightThirds = useMemo(() => computeNightThirds(prayerSchedule), [prayerSchedule])
  const hijriToday = useMemo(() => toHijriDate(now, cityTimeZoneFor(settings)), [now, settings])
  const nudges = useMemo(() => dailyIbadahNudges(now, prayerSchedule), [now, prayerSchedule])

  const audioOnly = settings?.audioOnly ?? true

  useEffect(() => {
    void (async () => {
      try {
        const data = (await window.sabil.series()) as { series: SeriesEntry[] }
        setSeries((data.series ?? []).filter((entry) => Boolean(entry.playlistId || entry.rssUrl || entry.archiveId)))
      } catch (err) {
        setLoadError(arabicError(String(err)))
      }
    })()
  }, [])

  // What arrived on his channels since he last looked.
  useEffect(() => {
    void (async () => {
      try {
        if (!window.sabil.newLessons) return
        const list = await window.sabil.newLessons()
        setFresh((list ?? []).slice(0, 5))
      } catch {
        setFresh([])
      }
    })()
  }, [])

  useEffect(() => {
    void (async () => {
      if (!wird) return
      try {
        const log = (await window.sabil.wirdLog()) as { days: Record<string, string[]>; streak: number }
        setDone((log.days[wird.dateKey] ?? []).length)
        setStreak(log.streak ?? 0)
      } catch {
        // non-blocking
      }
    })()
  }, [wird])

  const loadPlaylists = async (): Promise<void> => {
    try {
      if (window.sabil.playlists) {
        const list = (await window.sabil.playlists()) as Array<{ id: string; name: string }>
        setPlaylists(list ?? [])
      }
    } catch {
      // ignore
    }
  }

  const showSeries = async (entry: SeriesEntry): Promise<void> => {
    setOpenSeries(entry)
    setEpisodes([])
    setSeriesNote(null)
    setLoadingSeries(true)
    void loadPlaylists()
    try {
      const limit = Math.max(60, Math.min(200, entry.episodes || 80))
      const list = entry.archiveId
        ? ((await window.sabil.archiveLessons?.(entry.archiveId, limit)) as Lesson[])
        : entry.rssUrl
          ? ((await window.sabil.rssLessons?.(entry.rssUrl, limit)) as Lesson[])
          : entry.playlistId
            ? ((await window.sabil.seriesLessons(entry.playlistId, limit)) as Lesson[])
            : []
      setEpisodes(list ?? [])
      if (!list || list.length === 0) setSeriesNote('السلسلة دي مفيهاش حلقات ظاهرة دلوقتي.')
    } catch (error) {
      setSeriesNote(arabicError(error instanceof Error ? error.message : String(error)))
    } finally {
      setLoadingSeries(false)
    }
  }

  const playSeriesAll = (entry: SeriesEntry, list: Lesson[], startAt = 0): void => {
    const kind: 'audio' | 'video' = entry.rssUrl || entry.archiveId || audioOnly ? 'audio' : 'video'
    if (list.length > 0) {
      const tracks: Track[] = list.map((lesson) => ({
        videoId: lesson.videoId,
        playlistId: entry.playlistId ?? null,
        audioUrl: lesson.audioUrl ?? null,
        title: lesson.title,
        channel: entry.author,
        durationSeconds: lesson.durationSeconds,
        kind: lesson.audioUrl ? 'audio' : kind
      }))
      if (onPlayQueue) onPlayQueue(tracks, startAt)
      else onPlay?.(tracks[startAt] ?? tracks[0])
      return
    }
    if ((entry.archiveId || entry.rssUrl) && !entry.playlistId) {
      void (async () => {
        try {
          const fetched = entry.archiveId
            ? ((await window.sabil.archiveLessons?.(entry.archiveId, Math.max(60, entry.episodes || 150))) as Lesson[])
            : ((await window.sabil.rssLessons?.(entry.rssUrl!, Math.max(60, entry.episodes || 80))) as Lesson[])
          if (fetched && fetched.length > 0) {
            playSeriesAll(entry, fetched, 0)
            return
          }
        } catch {
          // open sheet to show clear error
        }
        void showSeries(entry)
      })()
      return
    }
    if (!entry.playlistId) {
      void showSeries(entry)
      return
    }
    const fallbackTrack: Track = {
      videoId: entry.firstVideoId || `pl:${entry.playlistId}`,
      playlistId: entry.playlistId,
      title: entry.title,
      channel: entry.author,
      durationSeconds: null,
      kind
    }
    if (onPlayQueue) onPlayQueue([fallbackTrack], 0)
    else onPlay?.(fallbackTrack)
  }

  const addEpisodeToPlaylist = async (playlistId: string, lesson: Lesson, author: string): Promise<void> => {
    try {
      let targetId = playlistId
      if (playlistId === '__new__') {
        const created = (await window.sabil.playlistCreate(openSeries?.title || 'قائمة جديدة')) as {
          playlists: Array<{ id: string; name: string }>
        }
        targetId = created.playlists[0]?.id ?? ''
        setPlaylists(created.playlists ?? [])
      }
      if (!targetId) return
      await window.sabil.playlistAdd(targetId, {
        videoId: lesson.videoId,
        title: lesson.title,
        channel: author,
        durationSeconds: lesson.durationSeconds ?? 0,
        playlistId: openSeries?.playlistId ?? null,
        audioUrl: lesson.audioUrl ?? null
      })
      setAddedFeedback((prev) => ({ ...prev, [lesson.videoId]: 'اتضاف' }))
    } catch (err) {
      setSeriesNote(arabicError(String(err)))
    }
  }

  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const entry of series) counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1)
    const order = ['تفسير', 'تجويد', 'حديث', 'عقيدة', 'فقه', 'سيرة', 'تزكية', 'بودكاست', 'تلاوات', 'دروس عامة']
    return [...counts.entries()]
      .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
      .map(([name, total]) => ({ name, total }))
  }, [series])

  const people = useMemo(() => {
    const inCategory = category ? series.filter((entry) => entry.category === category) : series
    const totals = new Map<string, number>()
    for (const entry of inCategory) totals.set(entry.author, (totals.get(entry.author) ?? 0) + 1)
    return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([name, total]) => ({ name, total }))
  }, [series, category])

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

  const startDownload = async (choice: DownloadChoice): Promise<void> => {
    if (!downloading || !window.sabil.startDownload) return
    await window.sabil.startDownload({
      url: downloading.url,
      videoId: downloading.videoId ?? null,
      title: downloading.title,
      channel: downloading.channel ?? null,
      scope: downloading.scope,
      quality: choice.quality,
      audioOnly: choice.audioOnly
    })
    setDownloading(null)
  }

  return (
    <section className="page landing">
      <div className="landing-top-grid">
        {wird ? (
          <article className="card wird-card compact">
            <div className="wird-line">
              <div>
                <div className="hijri-kicker">{hijriToday.formatted}</div>
                <h2 className="card-title">ورد اليوم</h2>
                <p className="muted small">
                  {done === 0 ? (
                    'لسه ما بدأتش'
                  ) : (
                    <>
                      خلصت <Num>{count(done, true)}</Num> من <Num>{toArabicDigits(WIRD_ITEMS.length)}</Num>
                    </>
                  )}
                  {streak > 0 ? ` · ${streakPhrase(streak)} ورا بعض` : ''}
                </p>
              </div>
              <div className="row">
                {onOpenAdhkari ? (
                  <button type="button" className="ghost-button small" onClick={() => onOpenAdhkari?.()}>
                    أذكاري
                  </button>
                ) : null}
                <button type="button" className="ghost-button small" onClick={onOpenWird}>
                  افتح الورد
                </button>
              </div>
            </div>
          </article>
        ) : null}

        <article className="card prayer-card">
          <div className="prayer-head">
            <div className="prayer-next">
              <span className="prayer-kicker">الصلاة القادمة · {prayerCity.name}</span>
              <div className="prayer-main-line">
                <strong className="prayer-name">{nextPrayer.name}</strong>
                <span className="prayer-clock">
                  <Num>{nextPrayer.timeLabel}</Num>
                </span>
                <span className="muted small">
                  باقي <Num>{nextPrayer.remainingLabel}</Num>
                </span>
              </div>
            </div>
            <div className="row">
              {onSettings ? (
                <select
                  className="prayer-city-select"
                  value={prayerSchedule.isGps ? '__gps__' : prayerCity.id}
                  onChange={(e) => {
                    if (e.target.value !== '__gps__') {
                      onSettings({ prayerCityId: e.target.value, prayerUseGps: false })
                    }
                  }}
                  aria-label="اختيار المدينة لمواقيت الصلاة"
                >
                  {prayerSchedule.isGps ? <option value="__gps__">{prayerCity.name} (GPS)</option> : null}
                  {PRAYER_CITIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <button
                type="button"
                className="ghost-button small"
                onClick={() => setPrayerExpanded((v) => !v)}
              >
                {prayerExpanded ? 'إخفاء' : 'المواقيت'}
              </button>
              {onOpenSalati ? (
                <button type="button" className="ghost-button small" onClick={() => onOpenSalati('tracker')}>
                  صلاتي
                </button>
              ) : null}
            </div>
          </div>

          {prayerExpanded ? (
            <>
              <div className="prayer-grid">
                {allPrayers.map((row) => (
                  <div key={row.key} className={`prayer-cell${row.key === nextPrayer.key ? ' next' : ''}`}>
                    <span className="prayer-cell-name">{row.name}</span>
                    <span className="prayer-cell-time">
                      <Num>{row.timeLabel}</Num>
                    </span>
                  </div>
                ))}
              </div>
              <div className="prayer-extras">
                <div className="qibla-box">
                  <svg className="qibla-compass" viewBox="0 0 48 48" aria-hidden="true">
                    <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.5" />
                    <text x="24" y="9" textAnchor="middle" fontSize="6.5" fill="currentColor" opacity="0.55">ش</text>
                    <g transform={`rotate(${qibla.bearingDeg} 24 24)`}>
                      <polygon points="24,8 27.5,24 24,21 20.5,24" fill="var(--gold)" />
                      <polygon points="24,40 27.5,24 24,27 20.5,24" fill="currentColor" opacity="0.28" />
                    </g>
                    <circle cx="24" cy="24" r="2.2" fill="var(--ink)" />
                  </svg>
                  <div className="qibla-meta">
                    <span className="qibla-title">
                      اتجاه القبلة · {qibla.directionLabel} (<Num>{`${toArabicDigits(qibla.bearingDeg)}°`}</Num>)
                    </span>
                    <span className="muted small">
                      المسافة لمكة المكرمة: <Num>{count(qibla.distanceKm, true)}</Num> كم
                    </span>
                  </div>
                </div>
                <div className="night-thirds">
                  <div className="night-cell">
                    <span className="muted small">منتصف الليل</span>
                    <strong>
                      <Num>{nightThirds.midnightLabel}</Num>
                    </strong>
                  </div>
                  <div className="night-cell">
                    <span className="muted small">الثلث الأخير</span>
                    <strong>
                      <Num>{nightThirds.lastThirdLabel}</Num>
                    </strong>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </article>
      </div>

      {resume && !resumeDismissed ? (
        <article className="card landing-resume">
          <div className="resume-main">
            <span className="resume-kicker">كمّل قراءتك</span>
            <span className="resume-line">
              <strong className="resume-page">
                صفحة <Num>{toArabicDigits(resume.page)}</Num>
              </strong>
              {resume.suraName ? <span className="resume-sura">سورة {resume.suraName}</span> : null}
            </span>
          </div>
          <div className="row">
            <button type="button" className="primary small" onClick={() => onOpenMushafPage?.(resume.page)}>
              افتح الصفحة
            </button>
            <button
              type="button"
              className="ghost-button small"
              onClick={() => {
                setResumeDismissed(true)
                try {
                  window.sessionStorage.setItem(RESUME_DISMISSED_KEY, '1')
                } catch {
                  // session-only hiding is a convenience; failing to remember it is harmless
                }
              }}
            >
              إخفاء
            </button>
          </div>
        </article>
      ) : null}

      {nudges.length > 0 ? (
        <div className="ibadah-nudges">
          {nudges.map((nudge) => (
            <article key={nudge.id} className="card ibadah-nudge-card">
              <div className="ibadah-nudge-text">
                <span className="ibadah-badge">{nudge.badge}</span>
                <strong className="ibadah-title">{nudge.title}</strong>
                <p className="muted small" style={{ margin: 0 }}>
                  {nudge.detail}
                </p>
              </div>
              {nudge.action ? (
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => {
                    const a = nudge.action!
                    if (a.kind === 'mushaf') onOpenMushafPage?.(a.page)
                    else if (a.kind === 'adhkar') onOpenAdhkari?.(a.categoryId)
                    else if (a.kind === 'duas') onOpenDuas?.()
                  }}
                >
                  {nudge.action.label}
                </button>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}

      {recent && recent.length > 0 && onPlay ? (
        <article className="card landing-continue">
          <div className="fresh-head">
            <h2 className="card-title">كمّل اللي بدأته</h2>
          </div>
          <div className="continue">
            {recent.slice(0, 3).map((item) => (
              <button
                key={item.videoId}
                type="button"
                className="continue-item"
                onClick={() =>
                  onPlay({
                    videoId: item.videoId,
                    playlistId: item.playlistId ?? null,
                    audioUrl: item.audioUrl ?? null,
                    startSeconds: item.seconds,
                    title: item.title,
                    channel: item.channel,
                    durationSeconds: item.durationSeconds,
                    kind: item.audioUrl ? 'audio' : audioOnly ? 'audio' : 'video'
                  })
                }
              >
                <Thumb
                  videoId={item.videoId.startsWith('rss:') || item.videoId.startsWith('audio:') ? null : item.videoId}
                  playlistId={item.playlistId}
                  title={item.title}
                  subtitle={item.channel}
                  size="sm"
                />
                <span className="continue-text">
                  <span className="clamp">{item.title}</span>
                  {item.channel ? <span className="muted small">{item.channel}</span> : null}
                </span>
                <span className="muted small">
                  <Num>{clockTime(item.seconds)}</Num>
                </span>
              </button>
            ))}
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
                void window.sabil.newLessonsSeen().catch(() => undefined)
                setFresh([])
              }}
            >
              شفتهم
            </button>
          </div>
          <ul className="fresh-list">
            {fresh.map((lesson) => (
              <li key={lesson.videoId}>
                <Thumb videoId={lesson.videoId} title={lesson.title} subtitle={lesson.channel} size="sm" />
                <button
                  type="button"
                  className="fresh-title"
                  onClick={() =>
                    onPlay?.({
                      videoId: lesson.videoId,
                      title: lesson.title,
                      channel: lesson.channel,
                      durationSeconds: lesson.durationSeconds,
                      kind: audioOnly ? 'audio' : 'video'
                    })
                  }
                >
                  {lesson.title}
                </button>
                <span className="series-meta">
                  {lesson.channel}
                  {lesson.durationSeconds ? (
                    <>
                      {' · '}
                      <Num>{humanDuration(lesson.durationSeconds)}</Num>
                    </>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </article>
      ) : null}

      {loadError ? <p className="notice error">{loadError}</p> : null}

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
            <span className="chip-count">
              <Num>{count(entry.total, true)}</Num>
            </span>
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
                <span>{group.author}</span>
                <span className="series-author-count">{seriesLabel(group.items.length)}</span>
              </h3>
              <ul className="series-list">
                {group.items.map((entry) => (
                  <li key={entry.playlistId || entry.title} className="series-row">
                    <button
                      type="button"
                      className="series-row-btn"
                      onClick={() => void showSeries(entry)}
                    >
                      <Thumb
                        videoId={entry.firstVideoId}
                        playlistId={entry.playlistId}
                        title={entry.title}
                        subtitle={entry.author}
                        size="sm"
                      />
                      <span className="series-row-text">
                        <span className="series-title">{entry.title}</span>
                        <span className="series-meta">
                          {episodeLabel(entry.episodes)}
                          {entry.rssUrl || entry.archiveId ? ' · صوت مباشر' : ''}
                          {category === null ? ` · ${entry.category}` : ''}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="ghost-button small"
                      onClick={() => playSeriesAll(entry, [])}
                      title="شغّل السلسلة جوّه التطبيق"
                    >
                      شغّل
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      {openSeries ? (
        <div className="sheet-backdrop" onClick={() => setOpenSeries(null)}>
          <div className="series-sheet" role="dialog" aria-label={openSeries.title} onClick={(e) => e.stopPropagation()}>
            <div className="series-sheet-head">
              <div>
                <h3 className="series-sheet-title">{openSeries.title}</h3>
                <p className="muted small">
                  {openSeries.author}
                  {openSeries.episodes ? (
                    <>
                      {' · '}
                      {countPhrase(openSeries.episodes, EPISODE_FORMS)}
                    </>
                  ) : null}
                </p>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="primary small"
                  onClick={() => playSeriesAll(openSeries, episodes, 0)}
                >
                  شغّل السلسلة
                </button>
                <button type="button" className="ghost-button small" onClick={() => setOpenSeries(null)}>
                  اقفل
                </button>
              </div>
            </div>

            {loadingSeries ? <SkeletonRows rows={5} label="بنجيب الحلقات…" /> : null}
            {seriesNote ? <p className="notice error">{seriesNote}</p> : null}

            <ul className="series-sheet-list">
              {episodes.map((lesson, idx) => (
                <li key={lesson.videoId}>
                  <Thumb videoId={lesson.videoId} title={lesson.title} subtitle={openSeries.author} size="sm" />
                  <div className="series-ep-main">
                    <button
                      type="button"
                      className="lesson-title"
                      onClick={() => playSeriesAll(openSeries, episodes, idx)}
                    >
                      {lesson.title}
                    </button>
                    {lesson.durationSeconds ? (
                      <span className="series-meta">
                        <Num>{humanDuration(lesson.durationSeconds)}</Num>
                      </span>
                    ) : null}
                  </div>
                  <div className="series-ep-actions">
                    {onToggleFavorite ? (
                      <button
                        type="button"
                        className={`star-btn${favIds?.has(lesson.videoId) ? ' active' : ''}`}
                        onClick={() =>
                          onToggleFavorite({
                            videoId: lesson.videoId,
                            title: lesson.title,
                            channel: openSeries.author,
                            durationSeconds: lesson.durationSeconds ?? 0,
                            playlistId: openSeries.playlistId,
                            audioUrl: lesson.audioUrl ?? null
                          })
                        }
                        title={favIds?.has(lesson.videoId) ? 'شيل من المفضلة' : 'أضف للمفضلة'}
                      >
                        {favIds?.has(lesson.videoId) ? '★' : '☆'}
                      </button>
                    ) : null}
                    {typeof window.sabil.playlistAdd === 'function' ? (
                      <select
                        className="add-to-list"
                        value=""
                        onChange={(e) => {
                          if (e.target.value) void addEpisodeToPlaylist(e.target.value, lesson, openSeries.author)
                        }}
                        aria-label="أضف إلى قائمة"
                      >
                        <option value="">{addedFeedback[lesson.videoId] ?? '+ قائمة'}</option>
                        {playlists.map((pl) => (
                          <option key={pl.id} value={pl.id}>
                            {pl.name}
                          </option>
                        ))}
                        <option value="__new__">قائمة جديدة…</option>
                      </select>
                    ) : null}
                    {typeof window.sabil.startDownload === 'function' ? (
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() => {
                          if (lesson.audioUrl) {
                            void window.sabil.startDownload({
                              url: lesson.audioUrl,
                              videoId: lesson.videoId,
                              title: lesson.title,
                              channel: openSeries.author,
                              scope: 'single',
                              quality: settings?.quality ?? 'best',
                              audioOnly: true,
                              sourceKind: 'licensed'
                            })
                            setAddedFeedback((prev) => ({ ...prev, [lesson.videoId]: 'بدأ التنزيل' }))
                          } else {
                            setDownloading({
                              url: lesson.url,
                              videoId: lesson.videoId,
                              title: lesson.title,
                              channel: openSeries.author,
                              scope: 'single'
                            })
                          }
                        }}
                      >
                        نزّل
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {downloading && settings ? (
        <DownloadDialog
          title={downloading.title}
          scope={downloading.scope}
          settings={settings}
          onCancel={() => setDownloading(null)}
          onStart={startDownload}
        />
      ) : null}
    </section>
  )
}
