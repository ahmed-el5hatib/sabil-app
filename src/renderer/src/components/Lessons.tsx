import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PlaylistItem } from '../../../shared/playlists'
import type { AppState, Channel, ChannelLessons, Lesson, Settings, ToolState } from '../../../shared/types'
import { normaliseArabic } from '../lib/arabic'
import { arabicError, clockTime, errorDetail, humanDuration, pageNumber, toArabicDigits } from '../lib/format'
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

/** A channel whose lessons come from one playlist he chose, not from a channel tab. */
function isPlaylistSource(channel: Channel | null | undefined): boolean {
  return Boolean(channel?.url && /[?&]list=/.test(channel.url))
}

interface Placement {
  sura: number | null
  from: number | null
  to: number | null
}

function placeOf(title: string, suras: Array<{ n: number; name: string; tname?: string }>): Placement {
  // The uploaders write the ayah numbers in Arabic-Indic digits («آية ١٧٩-١٨١»),
  // and \d does not match those, so they are folded before the range is read.
  const text = normaliseArabic(title).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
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
  // The channel name is already on the header, so a row does not repeat it.
  const trimmed = title
    .trim()
    .replace(/^(?:الشيخ\s+)?الشعراوي\s*[|:،-]\s*/, '')
    .trim()
  // «… تفسير سورة الأعراف، (آية ١٧٩-١٨١)»: the bracketed part is what tells two
  // parts of one sura apart, and it is the first thing a clamped line loses.
  // It goes on its own line, in the uploader's own words.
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
  const [selected, setSelected] = useState<string | null>(null)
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
  const [downloading, setDownloading] = useState<{ url: string; videoId?: string; title: string; channel?: string; scope: 'single' | 'playlist' } | null>(null)

  const teaching = useMemo(() => channels.filter((entry) => (entry.kind ?? 'lesson') === 'lesson'), [channels])
  const channel = teaching.find((entry) => entry.id === selected) ?? null
  const channelReady = Boolean(channel && channel.url && (channel.verified || channel.userAdded || isPlaylistSource(channel)))

  const load = useCallback(
    async (channelId: string, request: { force?: boolean; more?: boolean } = {}) => {
      setLoading(true)
      try {
        const result = await window.sabil.lessons(channelId, request)
        setLessons(result)
      } catch (err) {
        setLessons({ channelId, lessons: [], total: null, hasMore: false, fetchedAt: null, error: arabicError(String(err)) })
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void window.sabil
      .playlists()
      .then((next) => setPlaylists((next as Array<{ id: string; name: string }>) ?? []))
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
  }, [selected])

  useEffect(() => {
    void window.sabil
      .mushafMeta()
      .then((meta) => {
        setSuras((meta as { suras: Array<{ n: number; name: string; tname?: string }> }).suras)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!focusChannel) return
    if (channels.some((entry) => entry.id === focusChannel)) setSelected(focusChannel)
  }, [focusChannel, channels])

  useEffect(() => {
    if (selected) return
    const first = teaching.find((entry) => entry.url && (entry.verified || entry.userAdded || isPlaylistSource(entry)))
    if (first) setSelected(first.id)
  }, [teaching, selected])

  useEffect(() => {
    if (!selected || !channelReady) return
    setLessons(null)
    void load(selected)
  }, [selected, channelReady, load])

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
      if (added) setSelected(added.id)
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
      if (selected === id) {
        setSelected(null)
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
        const created = (await window.sabil.playlistCreate(channel?.name || 'قائمة جديدة')) as {
          playlists: Array<{ id: string; name: string }>
        }
        targetId = created.playlists[0]?.id ?? ''
        setPlaylists(created.playlists ?? [])
      }
      if (!targetId) return
      await window.sabil.playlistAdd(targetId, {
        videoId: lesson.videoId,
        title,
        channel: channel?.name ?? '',
        durationSeconds: lesson.durationSeconds ?? 0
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
      // No readable range means we have nothing better than what the uploader
      // wrote, so his own words stay: a made-up «تفسير سورة كذا» would be the same
      // line for every part of that sura.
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
        order: row.place.sura === null ? Number.MAX_SAFE_INTEGER : row.place.sura * 10000 + (row.place.from ?? 0)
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
    const kind: 'audio' | 'video' = settings.audioOnly ? 'audio' : 'video'
    if (onPlayQueue && lessonRows.length > 1) {
      const tracks: Track[] = lessonRows.map((row) => ({
        videoId: row.lesson.videoId,
        title: row.title,
        channel: channel?.name ?? null,
        durationSeconds: row.lesson.durationSeconds,
        kind
      }))
      const startAt = Math.max(0, tracks.findIndex((t) => t.videoId === lesson.videoId))
      onPlayQueue(tracks, startAt)
      return
    }
    onPlay({
      videoId: lesson.videoId,
      title,
      channel: channel?.name ?? null,
      durationSeconds: lesson.durationSeconds,
      kind
    })
  }

  const progressOf = (videoId: string): { done: boolean; time?: string } | null => {
    const place = places[videoId]
    if (!place || place.seconds < 5) return null
    const total = place.durationSeconds
    if (total && place.seconds >= total - 20) return { done: true }
    return { done: false, time: clockTime(place.seconds) }
  }

  return (
    <section className="page lessons">
      <header className="page-head">
        <div>
          <h1 className="display">دروس</h1>
          <p className="muted">قنوات المشايخ الموثّقة، والتشغيل كامل جوّه سبيل.</p>
        </div>
        <div className="row">
          <input
            className="input"
            placeholder="الصق رابط قناة أو @اسم"
            value={adding}
            onChange={(event) => setAdding(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void addChannel()
            }}
          />
          <button type="button" className="ghost-button" disabled={busyAdd} onClick={() => void addChannel()}>
            {busyAdd ? 'بيضيف…' : 'أضف قناة'}
          </button>
        </div>
      </header>

      {addError ? <p className="notice error">{addError}</p> : null}

      <div className="lessons-body">
        <ul className="channel-list">
          {teaching.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className={`channel${selected === entry.id ? ' active' : ''}${entry.verified || entry.userAdded ? '' : ' pending'}`}
                onClick={() => setSelected(entry.id)}
              >
                <span className="channel-name">{entry.name}</span>
                <span className="channel-state">
                  {entry.verified ? 'قناة رسمية' : entry.userAdded ? 'أضفتها بنفسك' : isPlaylistSource(entry) ? 'قائمة من قناة تانية' : 'لسه بتتحقق'}
                </span>
              </button>
              {entry.userAdded ? (
                <button type="button" className="remove" title="شيل القناة" onClick={() => void removeChannel(entry.id)}>
                  ×
                </button>
              ) : null}
            </li>
          ))}
        </ul>

        <div className="lesson-pane">
          {!channel ? (
            <div className="pad">
              <p className="muted">اختار قناة من القايمة على اليمين.</p>
            </div>
          ) : !channelReady ? (
            <div className="pad">
              <p className="muted">
                {channel.name}: القناة لسه بتتحقق. مش هنعرض ولا نشغّل حاجة باسمها قبل ما نتأكد إنها قناته الرسمية.
              </p>
              {channel.note ? <p className="muted small">{channel.note}</p> : null}
            </div>
          ) : (
            <>
              <div className="lesson-pane-head">
                <h2 className="card-title">
                  {channel.name}
                  {channel.verified ? (
                    <span className="badge verified" title={channel.note ?? ''}>
                      موثّقة
                    </span>
                  ) : null}
                </h2>
                {channel.sourceName ? <span className="muted small channel-source">{channel.sourceName}</span> : null}
                {isPlaylistSource(channel) && channel.note ? (
                  <p className="muted small channel-credit">{channel.note}</p>
                ) : null}
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => void load(channel.id, { force: true })}
                  disabled={loading}
                  title="يجيب آخر الدروس من القناة"
                >
                  {loading ? 'بيجيب…' : 'تحديث القائمة'}
                </button>
              </div>

              <div className="lesson-search">
                <input
                  className="input"
                  value={query}
                  placeholder="دوّر في دروس القناة"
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
                      <Thumb videoId={row.lesson.videoId} title={row.title} subtitle={channel.name} size="md" />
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
                                channel: channel.name,
                                durationSeconds: row.lesson.durationSeconds ?? 0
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
                          onClick={() =>
                            setDownloading({
                              url: row.lesson.url,
                              videoId: row.lesson.videoId,
                              title: row.title,
                              channel: channel.name,
                              scope: 'single'
                            })
                          }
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
                    onClick={() => void load(channel.id, { more: true })}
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
                <p className="muted pad">مفيش دروس ظاهرة في القناة دي.</p>
              ) : null}

              <div className="row end">
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() =>
                    setDownloading({
                      url: channel.url,
                      title: `${channel.name} — القناة كلها`,
                      channel: channel.name,
                      scope: 'playlist'
                    })
                  }
                >
                  نزّل القناة كلها
                </button>
              </div>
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
