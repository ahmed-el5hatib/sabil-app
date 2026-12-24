import { useEffect, useMemo, useState } from 'react'
import {
  LIVE_RADIO_CHANNELS,
  RADIO_CATEGORIES,
  RADIO_STATIONS,
  parseFavouriteRadioIds,
  type RadioCategory,
  type RadioStation
} from '../../../shared/radio'
import { highlightSegments } from '../../../shared/library-core'
import { normaliseArabic } from '../lib/arabic'
import { arabicError, count, toArabicDigits } from '../lib/format'
import { Num } from './Num'
import type { Track } from './Player'

const RADIO_FAV_KEY = 'sabil.radio.favs.v1'

interface Props {
  activeTrackId?: string | null
  onPlayQueue: (tracks: Track[], at: number) => void
}

function loadFavRadioIds(): string[] {
  try {
    return parseFavouriteRadioIds(window.localStorage.getItem(RADIO_FAV_KEY))
  } catch {
    return []
  }
}

function stationToTrack(station: RadioStation): Track {
  return {
    videoId: `radio:${station.id}`,
    audioUrl: station.url,
    title: station.name,
    channel: 'بث إذاعي مباشر',
    durationSeconds: null,
    kind: 'audio'
  }
}

export default function Radio({ activeTrackId, onPlayQueue }: Props): React.JSX.Element {
  const [cat, setCat] = useState<RadioCategory | 'all' | 'fav'>('all')
  const [query, setQuery] = useState('')
  const [favs, setFavs] = useState<string[]>(() => loadFavRadioIds())
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [offlineWarn, setOfflineWarn] = useState(false)

  useEffect(() => {
    const on = (): void => {
      setOnline(true)
      setOfflineWarn(false)
    }
    const off = (): void => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const toggleFav = (id: string): void => {
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      try {
        window.localStorage.setItem(RADIO_FAV_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const cairo = RADIO_STATIONS[0]

  const filtered = useMemo(() => {
    const needle = normaliseArabic(query.trim())
    return RADIO_STATIONS.filter((st) => {
      if (cat === 'fav' && !favs.includes(st.id)) return false
      if (cat !== 'all' && cat !== 'fav' && st.category !== cat) return false
      if (!needle) return true
      return normaliseArabic(st.name).includes(needle) || normaliseArabic(st.subtitle).includes(needle)
    })
  }, [cat, query, favs])

  const startStation = (list: RadioStation[], idx: number): void => {
    if (!online) {
      setOfflineWarn(true)
      return
    }
    setOfflineWarn(false)
    const chosen = list[idx]
    if (chosen) {
      setLastId(chosen.id)
      try {
        window.localStorage.setItem('sabil.radio.last.v1', chosen.id)
      } catch {
        // ignore
      }
    }
    onPlayQueue(list.map(stationToTrack), Math.max(0, idx))
  }

  const cairoActive = activeTrackId === `radio:${cairo.id}`

  // بث مباشر من يوتيوب: بنسأل القناة وقت الضغط، ولو مش بتبثّ بنقول له.
  const [liveBusy, setLiveBusy] = useState<string | null>(null)
  const [status, setStatus] = useState<Record<string, boolean>>({})
  const [lastId, setLastId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem('sabil.radio.last.v1')
    } catch {
      return null
    }
  })

  // فحص سريع للروابط عشان ما يفتحش بث ميت
  useEffect(() => {
    void window.sabil
      .radioStatus()
      .then((payload) => setStatus(payload?.status ?? {}))
      .catch(() => undefined)
  }, [])

  const lastStation = RADIO_STATIONS.find((station) => station.id === lastId) ?? null
  const [liveError, setLiveError] = useState<Record<string, string>>({})

  const playLive = async (channelId: string): Promise<void> => {
    setLiveBusy(channelId)
    setLiveError((prev) => ({ ...prev, [channelId]: '' }))
    try {
      const found = (await window.sabil.radioLive(channelId)) as { videoId?: string; title?: string; channel?: string }
      if (!found?.videoId) throw new Error('مفيش بث دلوقتي')
      onPlayQueue(
        [
          {
            videoId: found.videoId,
            title: found.title ?? found.channel ?? 'بث مباشر',
            channel: found.channel ?? '',
            durationSeconds: null,
            kind: 'video'
          }
        ],
        0
      )
    } catch (err) {
      setLiveError((prev) => ({ ...prev, [channelId]: arabicError(String(err)) }))
    } finally {
      setLiveBusy(null)
    }
  }

  return (
    <section className="page radio">
      <header className="page-head">
        <div>
          <h1 className="display">إذاعة القرآن الكريم</h1>
          <p className="muted">
            البث المباشر لإذاعة القرآن الكريم من القاهرة ونخبة من إذاعات التلاوة والتفسير (<Num>{count(RADIO_STATIONS.length, true)}</Num> إذاعة).
          </p>
        </div>
      </header>

      {lastStation ? (
        <article className="card radio-resume">
          <div>
            <div className="muted small">آخر إذاعة كنت سامعها</div>
            <div>{lastStation.name}</div>
          </div>
          <button
            type="button"
            className="primary small"
            onClick={() => {
              const at = RADIO_STATIONS.findIndex((station) => station.id === lastStation.id)
              startStation(RADIO_STATIONS, at >= 0 ? at : 0)
            }}
          >
            ▶ كمّل الاستماع
          </button>
        </article>
      ) : null}

      <article className="card radio-live">
        <h2 className="card-title" style={{ margin: 0 }}>
          بث مباشر من يوتيوب
        </h2>
        <p className="muted small" style={{ margin: '4px 0 10px' }}>
          بنسأل القناة نفسها وقت الضغط لو بتبثّ؛ ولو مش بتبثّ بنقولك بدل ما نعرض بث ميت.
        </p>
        <div className="radio-live-grid">
          {LIVE_RADIO_CHANNELS.map((channel) => (
            <div key={channel.id} className="radio-live-card">
              <button
                type="button"
                className="primary small"
                disabled={liveBusy === channel.id}
                onClick={() => void playLive(channel.id)}
              >
                {liveBusy === channel.id ? 'بيجرّب…' : '▶ اسمع البث'}
              </button>
              <div>
                <div>{channel.name}</div>
                <div className="muted small">{channel.note}</div>
                {liveError[channel.id] ? <div className="muted small">{liveError[channel.id]}</div> : null}
              </div>
            </div>
          ))}
        </div>
      </article>

      {!online || offlineWarn ? (
        <p className="notice">
          البث الإذاعي المباشر يحتاج اتصالًا بالإنترنت. بمجرد توفر الاتصال يعمل البث مباشرة حتى والشاشة مقفولة — والمصحف
          والأذكار والمكتبة يعملون أوفلاين بالكامل.
        </p>
      ) : null}

      <article className="card radio-hero">
        <div className="radio-live-badge">
          <span className="radio-live-dot" aria-hidden="true" />
          <span>بث مباشر · القاهرة · ٢٤ ساعة</span>
        </div>
        <div className="radio-hero-top">
          <div>
            <h2 className="display" style={{ margin: 0, fontSize: 24, color: 'var(--on-navy)' }}>
              {cairo.name}
            </h2>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              {cairo.subtitle} — تعمل في الخلفية وعلى شاشة القفل مع مؤقت النوم.
            </p>
          </div>
          <button
            type="button"
            className="radio-hero-btn"
            onClick={() => startStation(RADIO_STATIONS, 0)}
          >
            {cairoActive ? '● شغّالة الآن · إعادة البث' : '▶ تشغيل إذاعة القاهرة الآن'}
          </button>
        </div>
      </article>

      <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <input
          className="input"
          style={{ flex: '1 1 220px' }}
          value={query}
          placeholder="دوّر باسم القارئ أو الإذاعة…"
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="chips">
          {RADIO_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`chip${cat === c.id ? ' active' : ''}`}
              onClick={() => setCat(c.id)}
            >
              {c.label}
              {c.id === 'fav' && favs.length > 0 ? (
                <span className="chip-count">
                  <Num>{toArabicDigits(favs.length)}</Num>
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      <div className="radio-grid">
        {filtered.map((st, idx) => {
          const isNow = activeTrackId === `radio:${st.id}`
          const isFav = favs.includes(st.id)
          return (
            <article key={st.id} className={`card radio-card${isNow ? ' active' : ''}`}>
              <div className="radio-card-info">
                <span className="radio-card-title">
                  <span
                    className={`radio-dot ${status[st.id] === undefined ? 'unknown' : status[st.id] ? 'on' : 'off'}`}
                    aria-hidden="true"
                  />
                  {highlightSegments(st.name, query).map((part, partIndex) =>
                    part.match ? (
                      <mark key={partIndex} className="library-hit">
                        {part.text}
                      </mark>
                    ) : (
                      <span key={partIndex}>{part.text}</span>
                    )
                  )}
                </span>
                <span className="muted small">
                  {highlightSegments(st.subtitle, query).map((part, partIndex) =>
                    part.match ? (
                      <mark key={partIndex} className="library-hit">
                        {part.text}
                      </mark>
                    ) : (
                      <span key={partIndex}>{part.text}</span>
                    )
                  )}
                  {status[st.id] === false ? ' · الرابط مش شغّال دلوقتي' : ''}
                </span>
              </div>
              <div className="row" style={{ gap: 4, flex: 'none' }}>
                <button
                  type="button"
                  className={`star-btn${isFav ? ' active' : ''}`}
                  onClick={() => toggleFav(st.id)}
                  aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                >
                  {isFav ? '★' : '☆'}
                </button>
                <button
                  type="button"
                  className={isNow ? 'primary small' : 'ghost-button small'}
                  onClick={() => startStation(filtered, idx)}
                >
                  {isNow ? '● يعمل' : '▶ استمع'}
                </button>
              </div>
            </article>
          )
        })}
      </div>

      {filtered.length === 0 ? <p className="muted small">مفيش إذاعة مطابقة للبحث أو التصنيف ده.</p> : null}
    </section>
  )
}
