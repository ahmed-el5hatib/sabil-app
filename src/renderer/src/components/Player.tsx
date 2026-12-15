import { useCallback, useEffect, useRef, useState } from 'react'
import { arabicError, toArabicDigits } from '../lib/format'

export interface Track {
  videoId: string
  /** A file on this machine, used for a downloaded lesson or a check run. */
  localPath?: string | null
  title: string
  channel: string | null
  durationSeconds: number | null
  kind: 'audio' | 'video'
}

interface Props {
  track: Track
  queue: Track[]
  onNext: () => void
  onClose: () => void
}

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2]
const SLEEP = [15, 30, 45, 60]


/**
 * A bar title, cut at a word.
 *
 * The lesson names are long, and an ellipsis dropped by the layout lands in the
 * middle of a word, which reads as a bug rather than as a shortened name.
 */
/** The longest whole-word prefix of `text` that fits `width` pixels in `font`. */
function fitToWidth(text: string, width: number, font: string): string {
  if (!Number.isFinite(width) || width <= 0) return text
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return text
  ctx.font = font
  if (ctx.measureText(text).width <= width) return text
  const words = text.trim().split(/\s+/)
  let kept = ''
  for (const word of words) {
    const next = kept ? `${kept} ${word}` : word
    if (ctx.measureText(`${next}…`).width > width) break
    kept = next
  }
  return kept ? `${kept}…` : ''
}

function shortTitle(title: string, budget = 58): string {
  const clean = title.trim()
  if (clean.length <= budget) return clean
  const cut = clean.slice(0, budget)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 20 ? cut.slice(0, lastSpace) : cut).trim()}…`
}

function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const text = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
  return toArabicDigits(text)
}

/**
 * Our own player. Nothing from the provider is on screen: no frame, no
 * suggestions, no error numbers. A downloaded file plays from disk; anything
 * else plays from the stream address the engine resolves.
 */
export default function Player({ track, queue, onNext, onClose }: Props): React.JSX.Element {
  const media = useRef<HTMLVideoElement | null>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The title's budget follows the window, so a narrow bar shortens the name
  // instead of letting the layout cut it mid-word.
  const [viewWidth, setViewWidth] = useState(() => (typeof window === 'undefined' ? 1400 : window.innerWidth))
  const titleRef = useRef<HTMLDivElement | null>(null)
  const [barTitle, setBarTitle] = useState(track.title)
  useEffect(() => {
    const onResize = (): void => setViewWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // The bar title is measured against the box it is actually drawn in, in the
  // font it is actually drawn with, so the cut lands on a word and the ellipsis
  // we add is the only one he ever sees.
  useEffect(() => {
    const element = titleRef.current
    if (!element) return
    const style = getComputedStyle(element)
    const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const width = element.clientWidth
    const fitted = fitToWidth(track.title, width, font)
    setBarTitle(fitted || track.title)
  }, [track.title, viewWidth, track.channel])
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(track.durationSeconds ?? 0)
  const [rate, setRate] = useState(1)
  const [sleepAt, setSleepAt] = useState<number | null>(null)
  const [resumed, setResumed] = useState(false)

  // Load the address for this lesson, and the place it stopped last time.
  useEffect(() => {
    let alive = true
    setSrc(null)
    setError(null)
    setResumed(false)
    setPosition(0)
    if (track.localPath) {
      setSrc(`file://${track.localPath.split('\\').join('/')}`)
      return
    }
    void (async () => {
      try {
        const source = await window.sabil.stream({ videoId: track.videoId, kind: track.kind })
        if (alive) setSrc(source.url)
      } catch (err) {
        if (alive) setError(arabicError(String(err)))
      }
    })()
    return () => {
      alive = false
    }
  }, [track.videoId, track.kind, track.localPath])

  const save = useCallback(
    (seconds: number, total: number) => {
      if (!Number.isFinite(seconds) || seconds < 3) return
      void window.sabil.savePosition({
        videoId: track.videoId,
        title: track.title,
        channel: track.channel,
        seconds: Math.floor(seconds),
        durationSeconds: Number.isFinite(total) && total > 0 ? Math.floor(total) : null,
        at: Date.now()
      })
    },
    [track.videoId, track.title, track.channel]
  )

  // Save as it plays, and once more when the lesson changes or the bar closes.
  useEffect(() => {
    const element = media.current
    return () => {
      if (element) save(element.currentTime, element.duration)
    }
  }, [save])

  useEffect(() => {
    const element = media.current
    if (!element) return
    const tick = (): void => {
      setPosition(element.currentTime)
      if (Number.isFinite(element.duration) && element.duration > 0) setDuration(element.duration)
      if (Math.floor(element.currentTime) % 5 === 0) save(element.currentTime, element.duration)
      if (sleepAt && Date.now() >= sleepAt) {
        element.pause()
        setSleepAt(null)
      }
    }
    const ended = (): void => {
      save(0, 0)
      onNext()
    }
    element.addEventListener('timeupdate', tick)
    element.addEventListener('ended', ended)
    return () => {
      element.removeEventListener('timeupdate', tick)
      element.removeEventListener('ended', ended)
    }
  }, [save, sleepAt, onNext])

  const play = (): void => {
    const element = media.current
    if (!element) return
    void element.play().catch(() => setError('مش قادرين نشغّل الصوت دلوقتي. جرّب تاني.'))
  }

  const toggle = (): void => {
    const element = media.current
    if (!element) return
    if (element.paused) play()
    else element.pause()
  }

  const skip = (by: number): void => {
    const element = media.current
    if (!element) return
    element.currentTime = Math.max(0, Math.min(element.duration || 1e9, element.currentTime + by))
  }

  const seek = (value: number): void => {
    const element = media.current
    if (!element) return
    element.currentTime = value
    setPosition(value)
  }

  const changeRate = (value: number): void => {
    setRate(value)
    if (media.current) media.current.playbackRate = value
  }

  const remaining = Math.max(0, duration - position)

  return (
    <section className={`player-bar-global${track.kind === 'video' ? ' with-video' : ''}`} aria-label="المشغل">
      {track.kind === 'video' ? (
        <video
          ref={media}
          className="player-media"
          src={src ?? undefined}
          onLoadedMetadata={(event) => {
            const element = event.currentTarget
            if (Number.isFinite(element.duration) && element.duration > 0) setDuration(element.duration)
            element.playbackRate = rate
            if (!resumed) {
              setResumed(true)
              void window.sabil.positions().then((list) => {
                const saved = list.find((item) => item.videoId === track.videoId)
                if (saved && saved.seconds < (element.duration || Infinity) - 5) element.currentTime = saved.seconds
              })
              play()
            }
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setError('الفيديو مش راضي يشتغل. جرّب تنزّله وتشغّله من عندك.')}
        />
      ) : (
        <audio
          ref={media as unknown as React.RefObject<HTMLAudioElement>}
          src={src ?? undefined}
          onLoadedMetadata={(event) => {
            const element = event.currentTarget
            if (Number.isFinite(element.duration) && element.duration > 0) setDuration(element.duration)
            element.playbackRate = rate
            if (!resumed) {
              setResumed(true)
              void window.sabil.positions().then((list) => {
                const saved = list.find((item) => item.videoId === track.videoId)
                if (saved && saved.seconds < (element.duration || Infinity) - 5) element.currentTime = saved.seconds
              })
              play()
            }
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => setError('الصوت مش راضي يشتغل. جرّب تنزّله وتشغّله من عندك.')}
        />
      )}

      <div className="player-info">
        <div className="player-cover" aria-hidden="true" />
        <div className="player-text">
          <div className="player-title" ref={titleRef} title={track.title}>
            {barTitle}
          </div>
          <div className="muted small">{track.channel ?? ''}</div>
        </div>
      </div>

      <div className="player-controls">
        <button type="button" className="icon-button" onClick={() => skip(-15)} title="رجوع ١٥ ثانية">
          ↺{toArabicDigits(15)}
        </button>
        <button type="button" className="play-button" onClick={toggle} title={playing ? 'وقف' : 'شغّل'}>
          {playing ? '❚❚' : '▶'}
        </button>
        <button type="button" className="icon-button" onClick={() => skip(15)} title="تقدّم ١٥ ثانية">
          {toArabicDigits(15)}↻
        </button>

        <div className="player-seek">
          <span className="muted small player-time">{clock(position)}</span>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            step={1}
            value={Math.min(position, duration || position)}
            onChange={(event) => seek(Number(event.target.value))}
            aria-label="موضع التشغيل"
          />
          <span className="muted small player-time">باقي {clock(remaining)}</span>
        </div>

        <label className="player-rate">
          <span className="muted small">السرعة</span>
          <select value={rate} onChange={(event) => changeRate(Number(event.target.value))}>
            {RATES.map((value) => (
              <option key={value} value={value}>
                {toArabicDigits(value)}×
              </option>
            ))}
          </select>
        </label>

        <label className="player-rate">
          <span className="muted small">مؤقت النوم</span>
          <select
            value={sleepAt ? 'on' : 'off'}
            onChange={(event) => {
              const minutes = Number(event.target.value)
              setSleepAt(Number.isFinite(minutes) && minutes > 0 ? Date.now() + minutes * 60_000 : null)
            }}
          >
            <option value="off">مقفول</option>
            {SLEEP.map((minutes) => (
              <option key={minutes} value={minutes}>
                {toArabicDigits(minutes)} دقيقة
              </option>
            ))}
          </select>
        </label>

        <button type="button" className="icon-button" onClick={onClose} title="اقفل المشغل">
          ✕
        </button>
      </div>

      {!src && !error ? <p className="player-error">بنجهّز الدرس…</p> : null}
      {error ? (
        <p className="player-error">
          {error}
          <span className="player-error-hint"> لو يوتيوب طلب تسجيل دخول، اختار كوكيز المتصفح من الإعدادات.</span>
        </p>
      ) : null}
      {queue.length > 1 ? <span className="muted small player-queue">بعد كده: {queue.length - 1}</span> : null}
    </section>
  )
}
