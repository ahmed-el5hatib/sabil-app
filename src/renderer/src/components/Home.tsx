import { useEffect, useState } from 'react'
import type { PlaybackPosition, WirdDay } from '../../../shared/types'
import { arabicError, clockTime, count, countWords, toArabicDigits, todayLabel } from '../lib/format'
import { Num } from './Num'
import type { Track } from './Player'
import Thumb from './Thumb'

interface Props {
  wird: WirdDay | null
  recent: PlaybackPosition[]
  audioOnly?: boolean
  onShare: () => void
  onPlay: (track: Track) => void
}

function streakPhrase(days: number): string {
  if (days === 1) return 'يوم واحد'
  if (days === 2) return 'يومان'
  if (days <= 10) return `${countWords(days)} أيام`
  return `${countWords(days)} يومًا`
}

export default function Home({ wird, recent, audioOnly = true, onShare, onPlay }: Props): React.JSX.Element {
  const [done, setDone] = useState<string[]>([])
  const [streak, setStreak] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [dhikrCount, setDhikrCount] = useState(0)
  const [duaCount, setDuaCount] = useState(0)

  useEffect(() => {
    if (!wird) return
    let alive = true
    void (async () => {
      try {
        const log = (await window.sabil.wirdLog()) as { days: Record<string, string[]>; streak: number }
        if (!alive) return
        setDone(log.days[wird.dateKey] ?? [])
        setStreak(log.streak ?? 0)
      } catch (err) {
        if (alive) setError(arabicError(String(err)))
      }
    })()
    return () => {
      alive = false
    }
  }, [wird])

  const toggle = async (key: string): Promise<void> => {
    if (!wird) return
    setError(null)
    try {
      const next = done.includes(key) ? done.filter((entry) => entry !== key) : [...done, key]
      const result = (await window.sabil.wirdToggle(wird.dateKey, key, next.includes(key))) as {
        days: Record<string, string[]>
        streak: number
      }
      setDone(result.days[wird.dateKey] ?? [])
      setStreak(result.streak)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const tick = (key: string, onDark = false): React.JSX.Element => (
    <button
      type="button"
      className={`wird-tick${done.includes(key) ? ' on' : ''}${onDark ? ' on-dark' : ''}`}
      onClick={() => void toggle(key)}
      aria-pressed={done.includes(key)}
    >
      {done.includes(key) ? '✓ تم' : 'علّمت'}
    </button>
  )

  if (!wird) {
    return (
      <section className="page">
        <p className="muted">بيتجهّز…</p>
      </section>
    )
  }

  return (
    <section className="page home">
      <header className="page-head">
        <div>
          <h1 className="display">ورد اليوم</h1>
          <p className="muted">{todayLabel()}</p>
          <p className="muted small wird-progress">
            خلصت {countWords(done.length)} من ثلاثة
            {streak > 0 ? ` · ${streakPhrase(streak)} ورا بعض` : ''}
          </p>
        </div>
      </header>

      {error ? <p className="notice error">{error}</p> : null}

      <article className="card verse">
        <button type="button" className="verse-share" onClick={onShare}>
          شارك
        </button>
        <p className="verse-text">{wird.verse.text}</p>
        <div className="card-foot">
          <span className="ref">{wird.verse.ref}</span>
          {tick('verse', true)}
        </div>
      </article>

      <div className="pair">
        <article className="card">
          <h2 className="card-title">ذكر</h2>
          <p className="card-body">{wird.dhikr.text}</p>
          <div className="card-foot">
            <span className="ref">{wird.dhikr.ref}</span>
            {wird.dhikr.repeat && wird.dhikr.repeat > 1 ? (
              <button
                type="button"
                className={`dua-counter${dhikrCount >= wird.dhikr.repeat ? ' done' : ''}`}
                onClick={() => {
                  const target = wird.dhikr.repeat ?? 1
                  const next = dhikrCount + 1 > target ? 0 : dhikrCount + 1
                  setDhikrCount(next)
                  if (next === target && !done.includes('dhikr')) void toggle('dhikr')
                }}
                title="اضغط للعدّ"
              >
                {dhikrCount >= wird.dhikr.repeat ? (
                  <>✓ تم (<Num>{count(wird.dhikr.repeat, true)}</Num>)</>
                ) : (
                  <>
                    <Num>{toArabicDigits(dhikrCount)}</Num> / <Num>{toArabicDigits(wird.dhikr.repeat)}</Num>
                  </>
                )}
              </button>
            ) : null}
            {tick('dhikr')}
          </div>
        </article>

        <article className="card">
          <h2 className="card-title">دعاء</h2>
          <p className="card-body">{wird.dua.text}</p>
          <div className="card-foot">
            <span className="ref">{wird.dua.ref}</span>
            {wird.dua.repeat && wird.dua.repeat > 1 ? (
              <button
                type="button"
                className={`dua-counter${duaCount >= wird.dua.repeat ? ' done' : ''}`}
                onClick={() => {
                  const target = wird.dua.repeat ?? 1
                  const next = duaCount + 1 > target ? 0 : duaCount + 1
                  setDuaCount(next)
                  if (next === target && !done.includes('dua')) void toggle('dua')
                }}
                title="اضغط للعدّ"
              >
                {duaCount >= wird.dua.repeat ? (
                  <>✓ تم (<Num>{count(wird.dua.repeat, true)}</Num>)</>
                ) : (
                  <>
                    <Num>{toArabicDigits(duaCount)}</Num> / <Num>{toArabicDigits(wird.dua.repeat)}</Num>
                  </>
                )}
              </button>
            ) : null}
            {tick('dua')}
          </div>
        </article>
      </div>

      {recent.length > 0 ? (
        <article className="card">
          <h2 className="card-title">كمّل اللي بدأته</h2>
          <div className="continue">
            {recent.slice(0, 5).map((item) => (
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
                <Thumb videoId={item.videoId} playlistId={item.playlistId} title={item.title} subtitle={item.channel} size="sm" />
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

      <p className="muted small home-foot">
        الورد بيتغير لوحده كل يوم، وشغال من غير إنترنت. النصوص من مصدرها، والمرجع مكتوب معاها.
      </p>
    </section>
  )
}
