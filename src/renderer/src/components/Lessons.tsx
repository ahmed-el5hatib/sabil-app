import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildDirectory,
  curatedShelves,
  isYouTubeUrl,
  seriesAsChannel,
  type DirectoryPerson,
  type DirectorySource
} from '../../../shared/directory'
import type { PlaylistItem } from '../../../shared/playlists'
import type { AppState, Channel, ChannelLessons, Lesson, SeriesEntry, Settings, ToolState } from '../../../shared/types'
import { episodeNumber } from '../../../shared/lessons-order'
import { normaliseArabic } from '../lib/arabic'
import { arabicError, clockTime, count, errorDetail, humanDuration, pageNumber, toArabicDigits } from '../lib/format'
import DownloadDialog, { type DownloadChoice } from './DownloadDialog'
import { Num } from './Num'
import type { Track } from './Player'
import Thumb from './Thumb'

interface Props {
  channels: Channel[]
  settings: Settings
  tools: ToolState
  favIds?: Set<string>
  onToggleFavorite?: (item: PlaylistItem) => void
  onChannels: (channels: AppState['channels']) => void
  onSettings: (patch: Partial<Settings>) => Promise<void>
  onOpenSettings: () => void
  focusChannel?: string | null
  onPlay: (track: Track) => void
  onPlayQueue?: (tracks: Track[], at?: number) => void
}

type ViewMode = 'people' | 'shelves' | 'mine'

function isPlaylistSource(channel: Channel | null | undefined): boolean {
  return Boolean(channel?.url && /[?&]list=/.test(channel.url))
}

function isRssSource(channel: Channel | null | undefined): boolean {
  return Boolean(channel?.url && !isYouTubeUrl(channel.url))
}

interface Placement {
  sura: number | null
  from: number | null
  to: number | null
}

function placeOf(title: string, suras: Array<{ n: number; name: string; tname?: string }>): Placement {
  const text = normaliseArabic(title).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  // «كتاب الجمعة» أو «باب الجمعة» اسم باب في كتاب حديث، مش سورة الجمعة. من غير
  // الشرط ده كان بياخد هيدر «سورة الجمعة» الذهبي وهو كتاب.
  if (/(كتاب|باب|حديث)/.test(text) && !/(سورة|surah|surat)/.test(text)) return { sura: null, from: null, to: null }
  const range = /(?:verses?|ayah|ayat|ايات|الايات|من الاية)\s*(\d+)(?:\s*(?:to|till|-|الى|إلى)\s*(\d+))?/.exec(text)
  for (const sura of suras) {
    const names = [normaliseArabic(sura.name), normaliseArabic(sura.tname ?? '')].filter((name) => name.length > 2)
    if (!names.some((name) => text.includes(name))) continue
    return {
      sura: sura.n,
      from: range ? Number(range[1]) : null,
      to: range ? Number(range[2] ?? range[1]) : null
    }
  }
  return { sura: null, from: null, to: null }
}

function splitTitle(title: string): { name: string; detail: string } {
  const trimmed = title
    .trim()
    .replace(/^(?:الشيخ\s+)?الشعراوي\s*[|:،-]\s*/, '')
    .trim()
  const bracketed = /[،,]?\s*\(([^()]+)\)\s*$/.exec(trimmed)
  if (bracketed) {
    return {
      name: trimmed.slice(0, bracketed.index).trim().replace(/[،,]\s*$/, ''),
      detail: bracketed[1].trim()
    }
  }
  const parts = title.split(/\s+[—–-]\s+/)
  if (parts.length < 2) return { name: title, detail: '' }
  return { name: parts[0].trim(), detail: parts.slice(1).join(' — ').trim() }
}

function sourceCountLabel(n: number): React.JSX.Element {
  if (n === 1) return <>مصدر واحد</>
  if (n === 2) return <>مصدران</>
  return (
    <>
      <Num>{count(n, true)}</Num> {n <= 10 ? 'مصادر' : 'مصدر'}
    </>
  )
}

export default function Lessons({
  channels,
  settings,
  favIds,
  onToggleFavorite,
  onChannels,
  onPlay,
  onPlayQueue,
  focusChannel
}: Props): React.JSX.Element {
  const [view, setView] = useState<ViewMode>('people')
  const [series, setSeries] = useState<SeriesEntry[]>([])
  const [personFilter, setPersonFilter] = useState('')
  const [selectedPersonKey, setSelectedPersonKey] = useState<string | null>(null)
  const [activeSource, setActiveSource] = useState<Channel | null>(null)
  const [lessons, setLessons] = useState<ChannelLessons | null>(null)
  const [loading, setLoading] = useState(false)
  const [suras, setSuras] = useState<Array<{ n: number; name: string; tname?: string }>>([])
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Record<string, { seconds: number; durationSeconds: number | null }>>({})
  const [playlists, setPlaylists] = useState<Array<{ id: string; name: string }>>([])
  const [addedFeedback, setAddedFeedback] = useState<Record<string, string>>({})
  const [adding, setAdding] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [busyAdd, setBusyAdd] = useState(false)
  const [downloading, setDownloading] = useState<{
    url: string
    videoId?: string
    title: string
    channel?: string
    scope: 'single' | 'playlist'
  } | null>(null)
  const paneRef = useRef<HTMLDivElement | null>(null)

  const teaching = useMemo(() => channels.filter((entry) => (entry.kind ?? 'lesson') === 'lesson'), [channels])
  const userChannels = useMemo(() => teaching.filter((entry) => entry.userAdded), [teaching])
  const directory = useMemo(() => buildDirectory(teaching, series), [teaching, series])
  const allPeople = useMemo(() => [...directory.people, ...directory.podcasts], [directory])
  const shelves = useMemo(() => curatedShelves(series, 10), [series])

  const filteredDirectory = useMemo(() => {
    const q = normaliseArabic(personFilter.trim())
    if (!q) return directory
    const matches = (p: DirectoryPerson): boolean =>
      normaliseArabic(p.name).includes(q) || p.sources.some((s) => normaliseArabic(s.title).includes(q))
    return {
      people: directory.people.filter(matches),
      podcasts: directory.podcasts.filter(matches)
    }
  }, [directory, personFilter])

  const selectedPerson = useMemo(
    () => allPeople.find((p) => p.key === selectedPersonKey) ?? allPeople[0] ?? null,
    [allPeople, selectedPersonKey]
  )

  useEffect(() => {
    void window.sabil
      .series()
      .then((data) =>
        setSeries(((data as { series?: SeriesEntry[] })?.series ?? []).filter((s) => Boolean(s.playlistId || s.rssUrl || s.archiveId)))
      )
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    void window.sabil
      .playlists()
      .then((next) => setPlaylists((next as Array<{ id: string; name: string }>) ?? []))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    void window.sabil
      .mushafMeta()
      .then((meta) => {
        setSuras((meta as { suras: Array<{ n: number; name: string; tname?: string }> }).suras)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    void window.sabil
      .positions()
      .then((list) => {
        const map: Record<string, { seconds: number; durationSeconds: number | null }> = {}
        for (const item of list) map[item.videoId] = { seconds: item.seconds, durationSeconds: item.durationSeconds }
        setPlaces(map)
      })
      .catch(() => undefined)
  }, [activeSource?.id])

  // Focus a specific channel when jumped to from global search.
  useEffect(() => {
    if (!focusChannel) return
    const owner = allPeople.find((p) => p.sources.some((s) => s.channel.id === focusChannel))
    if (owner) {
      setView('people')
      setSelectedPersonKey(owner.key)
      const src = owner.sources.find((s) => s.channel.id === focusChannel)
      if (src) setActiveSource(src.channel)
    }
  }, [focusChannel, allPeople])

  // Select first person & source on initial load.
  useEffect(() => {
    if (!selectedPersonKey && allPeople.length > 0) {
      setSelectedPersonKey(allPeople[0].key)
    }
  }, [allPeople, selectedPersonKey])

  useEffect(() => {
    if (view !== 'people' || !selectedPerson) return
    const belongs = activeSource && selectedPerson.sources.some((s) => s.channel.id === activeSource.id)
    if (!belongs && selectedPerson.sources[0]) {
      setActiveSource(selectedPerson.sources[0].channel)
    }
  }, [view, selectedPerson, activeSource])

  const load = useCallback(async (source: Channel, request: { force?: boolean; more?: boolean } = {}) => {
    setLoading(true)
    try {
      if (isRssSource(source) && typeof window.sabil.rssLessons === 'function') {
        const items = await window.sabil.rssLessons(source.url, 120, request.force === true)
        setLessons({ channelId: source.id, lessons: items, total: items.length, hasMore: false, fetchedAt: Date.now(), error: null })
      } else {
        const result = await window.sabil.lessons(source.id, request)
        setLessons(result)
      }
    } catch (err) {
      setLessons({ channelId: source.id, lessons: [], total: null, hasMore: false, fetchedAt: null, error: arabicError(String(err)) })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!activeSource) return
    setLessons(null)
    setQuery('')
    void load(activeSource)
  }, [activeSource?.id, load])

  const addChannel = async (): Promise<void> => {
    const input = adding.trim()
    if (!input) return
    setBusyAdd(true)
    setAddError(null)
    try {
      const next = await window.sabil.addChannel(input)
      onChannels(next)
      setAdding('')
      const added = next[next.length - 1]
      if (added) {
        setView('mine')
        setActiveSource(added)
      }
    } catch (err) {
      setAddError(arabicError(String(err)))
    } finally {
      setBusyAdd(false)
    }
  }

  const removeChannel = async (id: string): Promise<void> => {
    try {
      const next = await window.sabil.removeChannel(id)
      onChannels(next)
      if (activeSource?.id === id) {
        setActiveSource(null)
        setLessons(null)
      }
    } catch (err) {
      setAddError(arabicError(String(err)))
    }
  }

  const startDownload = async (choice: DownloadChoice): Promise<void> => {
    if (!downloading) return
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

  const addLessonToPlaylist = async (playlistId: string, lesson: Lesson, title: string): Promise<void> => {
    try {
      let targetId = playlistId
      if (playlistId === '__new__') {
        const created = (await window.sabil.playlistCreate(activeSource?.name || 'قائمة جديدة')) as {
          playlists: Array<{ id: string; name: string }>
        }
        targetId = created.playlists[0]?.id ?? ''
        setPlaylists(created.playlists ?? [])
      }
      if (!targetId) return
      await window.sabil.playlistAdd(targetId, {
        videoId: lesson.videoId,
        title,
        channel: activeSource?.person || activeSource?.name || '',
        durationSeconds: lesson.durationSeconds ?? 0,
        audioUrl: lesson.audioUrl ?? null
      })
      setAddedFeedback((prev) => ({ ...prev, [lesson.videoId]: 'اتضاف' }))
    } catch (err) {
      setAddError(arabicError(String(err)))
    }
  }

  const arabicTitle = useCallback(
    (lesson: Lesson): string => {
      const place = placeOf(lesson.title, suras)
      if (place.sura === null) return lesson.title
      const name = suras.find((item) => item.n === place.sura)?.name ?? ''
      if (place.from === null) return lesson.title
      const range =
        place.to && place.to !== place.from
          ? `${pageNumber(place.from)}–${pageNumber(place.to)}`
          : pageNumber(place.from)
      return `تفسير سورة ${name} — الآيات ${range}`
    },
    [suras]
  )

  const rows = useMemo(() => {
    const list = (lessons?.lessons ?? []).filter((lesson) => {
      if (!query.trim()) return true
      const needle = normaliseArabic(query)
      return normaliseArabic(lesson.title).includes(needle) || normaliseArabic(arabicTitle(lesson)).includes(needle)
    })
    const placed = list
      .map((lesson) => ({ lesson, place: placeOf(lesson.title, suras) }))
      .map((row) => ({
        ...row,
        title: arabicTitle(row.lesson),
        order:
          row.place.sura === null
            ? (() => {
                // No sura: fall back to the episode number the title carries, so
                // an untitled-but-numbered series still reads in order.
                const episode = episodeNumber(row.lesson.title)
                return episode === null ? Number.MAX_SAFE_INTEGER : 1_000_000 + episode
              })()
            : row.place.sura * 10000 + (row.place.from ?? 0)
      }))
      .sort((a, b) => a.order - b.order)

    const out: Array<{ kind: 'sura'; sura: number; name: string } | { kind: 'lesson'; lesson: Lesson; title: string }> = []
    let currentSura = -1
    for (const row of placed) {
      if (row.place.sura !== null && row.place.sura !== currentSura) {
        currentSura = row.place.sura
        out.push({ kind: 'sura', sura: currentSura, name: suras.find((item) => item.n === currentSura)?.name ?? '' })
      }
      out.push({ kind: 'lesson', lesson: row.lesson, title: row.title })
    }
    return out
  }, [lessons, query, suras, arabicTitle])

  const lessonRows = useMemo(
    () => rows.filter((r): r is { kind: 'lesson'; lesson: Lesson; title: string } => r.kind === 'lesson'),
    [rows]
  )

  const playFromRow = (lesson: Lesson, title: string): void => {
    const defaultKind: 'audio' | 'video' = settings.audioOnly ? 'audio' : 'video'
    const label = activeSource?.person || activeSource?.name || null
    if (onPlayQueue && lessonRows.length > 1) {
      const tracks: Track[] = lessonRows.map((row) => ({
        videoId: row.lesson.videoId,
        audioUrl: row.lesson.audioUrl ?? null,
        title: row.title,
        channel: label,
        durationSeconds: row.lesson.durationSeconds,
        kind: row.lesson.audioUrl ? 'audio' : defaultKind
      }))
      const startAt = Math.max(0, tracks.findIndex((t) => t.videoId === lesson.videoId))
      onPlayQueue(tracks, startAt)
      return
    }
    onPlay({
      videoId: lesson.videoId,
      audioUrl: lesson.audioUrl ?? null,
      title,
      channel: label,
      durationSeconds: lesson.durationSeconds,
      kind: lesson.audioUrl ? 'audio' : defaultKind
    })
  }

  const progressOf = (videoId: string): { done: boolean; time?: string } | null => {
    const place = places[videoId]
    if (!place || place.seconds < 5) return null
    const total = place.durationSeconds
    if (total && place.seconds >= total - 20) return { done: true }
    return { done: false, time: clockTime(place.seconds) }
  }

  const openShelfSeries = (entry: SeriesEntry): void => {
    const ch = seriesAsChannel(entry)
    setActiveSource(ch)
    window.setTimeout(() => paneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  const renderPersonItem = (person: DirectoryPerson): React.JSX.Element => {
    const hasAudio = person.sources.some((s) => s.type === 'series' && Boolean(s.series.rssUrl))
    const isActive = selectedPerson?.key === person.key && view === 'people'
    return (
      <li key={person.key}>
        <button
          type="button"
          className={`channel${isActive ? ' active' : ''}`}
          onClick={() => {
            setView('people')
            setSelectedPersonKey(person.key)
            if (person.sources[0]) setActiveSource(person.sources[0].channel)
          }}
        >
          <span className="channel-name">{person.name}</span>
          <span className="channel-state">
            {sourceCountLabel(person.sources.length)}
            {hasAudio ? ' · صوت مباشر' : ''}
          </span>
        </button>
      </li>
    )
  }

  const renderSourceChip = (src: DirectorySource): React.JSX.Element => {
    const isRss = isRssSource(src.channel)
    const active = activeSource?.id === src.channel.id
    return (
      <button
        key={src.key}
        type="button"
        className={`chip${active ? ' active' : ''}`}
        onClick={() => setActiveSource(src.channel)}
        title={src.title}
      >
        {src.type === 'channel' ? (isPlaylistSource(src.channel) ? src.title : `قناة: ${src.title}`) : src.title}
        {isRss ? <span className="chip-count">صوت مباشر</span> : null}
      </button>
    )
  }

  return (
    <section className="page lessons">
      <header className="page-head">
        <div>
          <h1 className="display">بودكاست</h1>
          <p className="muted">المشايخ والبودكاست الدينية والقوائم المتنوعة — كل شيخ مجمّع في مكان واحد.</p>
        </div>
        <div className="row">
          <input
            className="input"
            placeholder="الصق رابط قناة أو قائمة تشغيل أو بودكاست"
            value={adding}
            onChange={(event) => setAdding(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void addChannel()
            }}
          />
          <button type="button" className="ghost-button" disabled={busyAdd} onClick={() => void addChannel()}>
            {busyAdd ? 'بيضيف…' : 'أضف رابط'}
          </button>
        </div>
      </header>

      {addError ? <p className="notice error">{addError}</p> : null}

      <div className="chips" style={{ marginBottom: 14 }}>
        <button type="button" className={`chip${view === 'people' ? ' active' : ''}`} onClick={() => setView('people')}>
          المشايخ والبودكاست
          <span className="chip-count">
            <Num>{count(allPeople.length, true)}</Num>
          </span>
        </button>
        <button type="button" className={`chip${view === 'shelves' ? ' active' : ''}`} onClick={() => setView('shelves')}>
          قوائم متنوعة
          <span className="chip-count">
            <Num>{count(shelves.length, true)}</Num>
          </span>
        </button>
        <button
          type="button"
          className={`chip${view === 'mine' ? ' active' : ''}`}
          onClick={() => {
            setView('mine')
            if (userChannels[0]) setActiveSource(userChannels[0])
          }}
        >
          قنواتك وقوائمك
          {userChannels.length > 0 ? (
            <span className="chip-count">
              <Num>{count(userChannels.length, true)}</Num>
            </span>
          ) : null}
        </button>
      </div>

      {view === 'shelves' ? (
        <div className="shelves-layout">
          <div className="shelves-grid">
            {shelves.map((shelf) => (
              <article key={shelf.id} className="card shelf-card">
                <h2 className="card-title" style={{ margin: 0 }}>
                  {shelf.title}
                </h2>
                <p className="muted small" style={{ margin: '2px 0 10px' }}>
                  {shelf.subtitle}
                </p>
                <ul className="shelf-items">
                  {shelf.items.map((item) => {
                    const isSel = activeSource?.id === seriesAsChannel(item).id
                    return (
                      <li key={`${shelf.id}-${item.playlistId ?? item.rssUrl ?? item.title}`}>
                        <button
                          type="button"
                          className={`shelf-item-btn${isSel ? ' active' : ''}`}
                          onClick={() => openShelfSeries(item)}
                        >
                          <Thumb
                            videoId={item.firstVideoId}
                            playlistId={item.playlistId}
                            title={item.title}
                            subtitle={item.author}
                            size="sm"
                          />
                          <span className="shelf-item-text">
                            <span className="shelf-item-title">{item.title}</span>
                            <span className="muted small">
                              {item.author}
                              {item.rssUrl ? ' · صوت مباشر' : ''}
                            </span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      <div className="lessons-body">
        {view !== 'shelves' ? (
          <div className="directory-col">
            {view === 'people' ? (
              <>
                <input
                  className="input"
                  style={{ width: '100%', marginBottom: 8 }}
                  value={personFilter}
                  placeholder="دوّر باسم شيخ أو بودكاست…"
                  onChange={(e) => setPersonFilter(e.target.value)}
                />
                <ul className="channel-list">
                  {filteredDirectory.people.length > 0 ? (
                    <li className="dir-section-head">المشايخ والعلماء</li>
                  ) : null}
                  {filteredDirectory.people.map(renderPersonItem)}
                  {filteredDirectory.podcasts.length > 0 ? (
                    <li className="dir-section-head">البودكاست الدينية</li>
                  ) : null}
                  {filteredDirectory.podcasts.map(renderPersonItem)}
                </ul>
              </>
            ) : (
              <ul className="channel-list">
                {userChannels.length === 0 ? (
                  <li className="muted small pad">
                    لسه ما ضفتش قنوات أو قوائم بنفسك. الصق أي رابط قناة أو قائمة يوتيوب أو بودكاست فوق.
                  </li>
                ) : (
                  userChannels.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        className={`channel${activeSource?.id === entry.id ? ' active' : ''}`}
                        onClick={() => setActiveSource(entry)}
                      >
                        <span className="channel-name">{entry.name}</span>
                        <span className="channel-state">{entry.note ?? 'أضفتها بنفسك'}</span>
                      </button>
                      <button
                        type="button"
                        className="remove"
                        title="شيل الرابط"
                        onClick={() => void removeChannel(entry.id)}
                      >
                        ×
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
        ) : null}

        <div className="lesson-pane" ref={paneRef}>
          {view === 'people' && selectedPerson && selectedPerson.sources.length > 1 ? (
            <div className="person-sources-bar">
              <div className="person-sources-head">
                <strong>{selectedPerson.name}</strong>
                <span className="muted small">{sourceCountLabel(selectedPerson.sources.length)} مجمّعة هنا</span>
              </div>
              <div className="person-sources-chips">{selectedPerson.sources.map(renderSourceChip)}</div>
            </div>
          ) : null}

          {!activeSource ? (
            <div className="pad">
              <p className="muted">اختار شيخ أو بودكاست أو سلسلة عشان تتصفح الحلقات وتشغّلها.</p>
            </div>
          ) : (
            <>
              <div className="lesson-pane-head">
                <h2 className="card-title">
                  {activeSource.name}
                  {isRssSource(activeSource) ? (
                    <span className="badge verified">صوت مباشر · أوفلاين</span>
                  ) : activeSource.verified ? (
                    <span className="badge verified" title={activeSource.note ?? ''}>
                      موثّقة
                    </span>
                  ) : null}
                </h2>
                {activeSource.note ? <p className="muted small channel-credit">{activeSource.note}</p> : null}
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => void load(activeSource, { force: true })}
                  disabled={loading}
                  title="يجيب آخر الحلقات"
                >
                  {loading ? 'بيجيب…' : 'تحديث القائمة'}
                </button>
              </div>

              <div className="lesson-search">
                <input
                  className="input"
                  value={query}
                  placeholder="دوّر في الحلقات"
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>

              {lessons?.error ? (
                <div className="notice error">
                  <p>{arabicError(lessons.error)}</p>
                  <details>
                    <summary>التفاصيل</summary>
                    <pre className="tech-block">{errorDetail(lessons.error)}</pre>
                  </details>
                </div>
              ) : null}

              <ul className="lesson-list">
                {rows.map((row) =>
                  row.kind === 'sura' ? (
                    <li key={`h-${row.sura}`} className="lesson-group">
                      سورة {row.name}
                    </li>
                  ) : (
                    <li key={row.lesson.videoId}>
                      <Thumb
                        videoId={row.lesson.videoId.startsWith('rss:') ? null : row.lesson.videoId}
                        title={row.title}
                        subtitle={activeSource.person || activeSource.name}
                        size="md"
                      />
                      <div className="lesson-text">
                        <button type="button" className="lesson-title" onClick={() => playFromRow(row.lesson, row.title)}>
                          {splitTitle(row.title).name}
                        </button>
                        <span className="lesson-meta">
                          {splitTitle(row.title).detail ? (
                            <span className="lesson-range">{splitTitle(row.title).detail}</span>
                          ) : null}
                          {row.lesson.durationSeconds ? (
                            <span className="muted small">
                              <Num>{humanDuration(row.lesson.durationSeconds)}</Num>
                            </span>
                          ) : null}
                          {row.lesson.audioUrl ? <span className="progress-label">صوت مباشر</span> : null}
                          {(() => {
                            const prog = progressOf(row.lesson.videoId)
                            if (!prog) return null
                            return prog.done ? (
                              <span className="progress-label">خلصت</span>
                            ) : (
                              <span className="progress-label">
                                وقفت عند <Num>{prog.time ?? ''}</Num>
                              </span>
                            )
                          })()}
                        </span>
                      </div>
                      <div className="lesson-actions">
                        <button type="button" className="primary small" onClick={() => playFromRow(row.lesson, row.title)}>
                          شغّل
                        </button>
                        {onToggleFavorite ? (
                          <button
                            type="button"
                            className={`star-btn${favIds?.has(row.lesson.videoId) ? ' active' : ''}`}
                            onClick={() =>
                              onToggleFavorite({
                                videoId: row.lesson.videoId,
                                title: row.title,
                                channel: activeSource.person || activeSource.name,
                                durationSeconds: row.lesson.durationSeconds ?? 0,
                                audioUrl: row.lesson.audioUrl ?? null
                              })
                            }
                            title={favIds?.has(row.lesson.videoId) ? 'شيل من المفضلة' : 'أضف للمفضلة'}
                          >
                            {favIds?.has(row.lesson.videoId) ? '★' : '☆'}
                          </button>
                        ) : null}
                        <select
                          className="add-to-list"
                          value=""
                          onChange={(event) => {
                            if (event.target.value) void addLessonToPlaylist(event.target.value, row.lesson, row.title)
                          }}
                          aria-label="أضف إلى قائمة"
                        >
                          <option value="">{addedFeedback[row.lesson.videoId] ?? '+ قائمة'}</option>
                          {playlists.map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {entry.name}
                            </option>
                          ))}
                          <option value="__new__">قائمة جديدة…</option>
                        </select>
                        <button
                          type="button"
                          className="ghost-button small"
                          onClick={() => {
                            if (row.lesson.audioUrl) {
                              void window.sabil.startDownload({
                                url: row.lesson.audioUrl,
                                videoId: row.lesson.videoId,
                                title: row.title,
                                channel: activeSource.person || activeSource.name,
                                scope: 'single',
                                quality: settings.quality,
                                audioOnly: true,
                                sourceKind: 'licensed'
                              })
                              setAddedFeedback((prev) => ({ ...prev, [row.lesson.videoId]: 'بدأ التنزيل' }))
                            } else {
                              setDownloading({
                                url: row.lesson.url,
                                videoId: row.lesson.videoId,
                                title: row.title,
                                channel: activeSource.person || activeSource.name,
                                scope: 'single'
                              })
                            }
                          }}
                        >
                          نزّل
                        </button>
                      </div>
                    </li>
                  )
                )}
              </ul>

              {lessons?.hasMore ? (
                <div className="lesson-more">
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => void load(activeSource, { more: true })}
                    disabled={loading}
                  >
                    {loading ? 'بيجيب…' : 'حمّل المزيد'}
                  </button>
                  {lessons.total !== null && lessons.total !== undefined ? (
                    <span className="muted small">
                      <Num>{toArabicDigits(lessons.lessons.length)}</Num> من <Num>{toArabicDigits(lessons.total)}</Num>
                    </span>
                  ) : null}
                </div>
              ) : null}
              {lessons && lessons.lessons.length === 0 && !loading && !lessons.error ? (
                <p className="muted pad">مفيش حلقات ظاهرة هنا دلوقتي.</p>
              ) : null}

              {!isRssSource(activeSource) ? (
                <div className="row end">
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() =>
                      setDownloading({
                        url: activeSource.url,
                        title: `${activeSource.name} — القائمة كلها`,
                        channel: activeSource.person || activeSource.name,
                        scope: 'playlist'
                      })
                    }
                  >
                    نزّل القائمة كلها
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      {downloading ? (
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
