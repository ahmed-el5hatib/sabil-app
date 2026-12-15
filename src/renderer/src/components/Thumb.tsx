import { useEffect, useState } from 'react'

const memCache = new Map<string, string | null>()

interface Props {
  videoId?: string | null
  playlistId?: string | null
  title: string
  subtitle?: string | null
  size?: 'sm' | 'md' | 'cover'
}

const PALETTES = ['navy', 'bronze', 'deep'] as const

function paletteFor(seed: string): (typeof PALETTES)[number] {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0
  return PALETTES[Math.abs(hash) % PALETTES.length]
}

function monogramOf(title: string, subtitle?: string | null): string {
  const clean = (subtitle || title || 'س')
    .replace(/^(الشيخ|أ\.د\.|أ\.د|د\.|م\.|سورة|تفسير|شرح|سلسلة|قناة|برنامج)\s+/g, '')
    .trim()
  return clean.slice(0, 1) || 'س'
}

/**
 * Thumbnail tile backed by the local disk cache.
 *
 * Fetches once by videoId (or playlistId's first video), caches on disk, and
 * shows offline afterwards. Whenever unavailable or offline before first fetch,
 * renders a designed Arabic geometric monogram tile — never a grey box.
 */
export default function Thumb({ videoId, playlistId, title, subtitle, size = 'md' }: Props): React.JSX.Element {
  const key = videoId ? `v:${videoId}` : playlistId ? `p:${playlistId}` : ''
  const [src, setSrc] = useState<string | null>(() => (key && memCache.has(key) ? (memCache.get(key) ?? null) : null))
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    setBroken(false)
    if (!key) {
      setSrc(null)
      return
    }
    if (memCache.has(key)) {
      setSrc(memCache.get(key) ?? null)
      return
    }
    let alive = true
    const fetcher = videoId
      ? window.sabil.thumb?.(videoId)
      : playlistId
        ? window.sabil.seriesThumb?.(playlistId)
        : Promise.resolve(null)
    if (!fetcher) return
    void fetcher
      .then((url) => {
        if (url) memCache.set(key, url)
        if (alive && url) setSrc(url)
      })
      .catch(() => {
        /* fallback tile stays visible */
      })
    return () => {
      alive = false
    }
  }, [key, videoId, playlistId])

  const tone = paletteFor(videoId || playlistId || title)
  const letter = monogramOf(title, subtitle)

  return (
    <span className={`thumb thumb-${size} thumb-fallback-${tone}`} aria-hidden="true">
      {src && !broken ? (
        <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <span className="thumb-monogram">
          <span className="thumb-glyph">{letter}</span>
        </span>
      )}
    </span>
  )
}
