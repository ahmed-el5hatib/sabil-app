import { useEffect, useMemo, useState } from 'react'
import { RADIO_CATEGORIES, RADIO_STATIONS, type RadioCategory, type RadioStation } from '../../../shared/radio'
import { normaliseArabic } from '../lib/arabic'
import { count, toArabicDigits } from '../lib/format'
import { Num } from './Num'
import type { Track } from './Player'

const RADIO_FAV_KEY = 'sabil.radio.favs.v1'

interface Props {
  activeTrackId?: string | null
  onPlayQueue: (tracks: Track[], at: number) => void
}

function loadFavRadioIds(): string[] {
  try {
    const raw = window.localStorage.getItem(RADIO_FAV_KEY)
    if (!raw) return ['cairo-quran']
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : ['cairo-quran']
  } catch {
    return ['cairo-quran']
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
    onPlayQueue(list.map(stationToTrack), Math.max(0, idx))
  }

  const cairoActive = activeTrackId === `radio:${cairo.id}`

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
                <span className="radio-card-title">{st.name}</span>
                <span className="muted small">{st.subtitle}</span>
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
