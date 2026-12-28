import { useEffect, useMemo, useState } from 'react'
import EmptyState from './EmptyState'
import { copyTextUniversal, TASBIH_PRESETS } from '../../../shared/companion'
import { recordTasbihTick } from '../../../shared/stats'
import type { DuaCategory } from '../../../shared/types'
import { dateKey } from '../../../shared/wird'
import { highlightSegments } from '../../../shared/library-core'
import { normaliseArabic } from '../lib/arabic'
import { count, toArabicDigits } from '../lib/format'
import { Num } from './Num'
import ShareCard, { type ShareCardPayload } from './ShareCard'

const TASBIH_STORE_KEY = 'sabil.tasbih.v1'

interface TasbihStore {
  day: string
  totalToday: number
  counts: Record<string, number>
}

function loadTasbih(cityTimeZone?: string): TasbihStore {
  const today = dateKey(new Date(), cityTimeZone)
  try {
    const raw = window.localStorage.getItem(TASBIH_STORE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TasbihStore>
      if (parsed.day === today) {
        return {
          day: today,
          totalToday: typeof parsed.totalToday === 'number' ? parsed.totalToday : 0,
          counts: parsed.counts && typeof parsed.counts === 'object' ? parsed.counts : {}
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return { day: today, totalToday: 0, counts: {} }
}

function saveTasbih(store: TasbihStore): void {
  try {
    window.localStorage.setItem(TASBIH_STORE_KEY, JSON.stringify(store))
  } catch {
    // ignore
  }
}

function pulse(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(14)
    }
  } catch {
    // ignore
  }
}

export default function Duas({
  categories,
  initialCategory,
  cityTimeZone
}: {
  categories: DuaCategory[]
  initialCategory?: string | null
  /** توقيت مدينة المستخدم: يوم الأدعية بيتقلب على نص ليل المدينة */
  cityTimeZone?: string
}): React.JSX.Element {
  const [section, setSection] = useState<'duas' | 'tasbih'>('duas')
  const [active, setActive] = useState(initialCategory || categories[0]?.id || '')
  const [query, setQuery] = useState('')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [cardPayload, setCardPayload] = useState<ShareCardPayload | null>(null)
  const [duaCounts, setDuaCounts] = useState<Record<string, number>>({})
  const [tasbih, setTasbih] = useState<TasbihStore>(() => loadTasbih(cityTimeZone))
  const [presetId, setPresetId] = useState<string>(TASBIH_PRESETS[0].id)
  const [freeMode, setFreeMode] = useState(false)

  useEffect(() => {
    if (initialCategory && categories.some((entry) => entry.id === initialCategory)) {
      setSection('duas')
      setActive(initialCategory)
    }
  }, [initialCategory, categories])

  const current = categories.find((entry) => entry.id === active) ?? categories[0]

  const displayedItems = useMemo(() => {
    const needle = normaliseArabic(query.trim())
    if (!needle) {
      return (current?.items ?? []).map((item, idx) => ({
        key: `${current?.id ?? 'c'}-${idx}`,
        categoryTitle: current?.title ?? '',
        item
      }))
    }
    const hits: Array<{ key: string; categoryTitle: string; item: DuaCategory['items'][number] }> = []
    for (const cat of categories) {
      cat.items.forEach((item, idx) => {
        if (normaliseArabic(item.text).includes(needle) || normaliseArabic(cat.title).includes(needle)) {
          hits.push({ key: `${cat.id}-${idx}`, categoryTitle: cat.title, item })
        }
      })
    }
    return hits
  }, [categories, current, query])

  const tapDuaCounter = (key: string, target: number): void => {
    pulse()
    setDuaCounts((prev) => {
      const next = (prev[key] ?? 0) + 1
      return { ...prev, [key]: next > target ? 0 : next }
    })
  }

  const copyDua = async (key: string, text: string, ref: string): Promise<void> => {
    const ok = await copyTextUniversal(`${text}\n— ${ref}`)
    if (ok) {
      setCopiedKey(key)
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800)
    }
  }

  const activePreset = TASBIH_PRESETS.find((p) => p.id === presetId) ?? TASBIH_PRESETS[0]
  const activeKey = freeMode ? 'free' : activePreset.id
  const currentBeadCount = tasbih.counts[activeKey] ?? 0
  const targetCount = freeMode ? 0 : activePreset.target
  const progressRatio = targetCount > 0 ? Math.min(1, currentBeadCount / targetCount) : 0
  const ringCircumference = 2 * Math.PI * 78

  const tapTasbih = (): void => {
    pulse()
    recordTasbihTick(dateKey(new Date(), cityTimeZone))
    setTasbih((prev) => {
      const today = dateKey(new Date(), cityTimeZone)
      const base = prev.day === today ? prev : { day: today, totalToday: 0, counts: {} }
      const nextCount = (base.counts[activeKey] ?? 0) + 1
      const updated: TasbihStore = {
        day: today,
        totalToday: base.totalToday + 1,
        counts: { ...base.counts, [activeKey]: nextCount }
      }
      saveTasbih(updated)
      return updated
    })
  }

  const resetCurrentTasbih = (): void => {
    setTasbih((prev) => {
      const updated: TasbihStore = {
        ...prev,
        counts: { ...prev.counts, [activeKey]: 0 }
      }
      saveTasbih(updated)
      return updated
    })
  }

  const nextPreset = (): void => {
    setFreeMode(false)
    const idx = TASBIH_PRESETS.findIndex((p) => p.id === presetId)
    const next = TASBIH_PRESETS[(idx + 1) % TASBIH_PRESETS.length]
    if (next) setPresetId(next.id)
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">{section === 'tasbih' ? 'السبحة والذكر' : 'دعاء بالموقف'}</h1>
          <p className="muted">
            {section === 'tasbih'
              ? 'سبحة هادية أوفلاين، بتعدّ لك الأذكار وتحفظ وردك اليومي على جهازك.'
              : 'اختار اللي انت فيه، واضغط على عدّاد الذكر عشان يعدّ لك.'}
          </p>
        </div>
        <div className="chips">
          <button
            type="button"
            className={`chip${section === 'duas' ? ' active' : ''}`}
            onClick={() => setSection('duas')}
          >
            الأدعية والأذكار
          </button>
          <button
            type="button"
            className={`chip${section === 'tasbih' ? ' active' : ''}`}
            onClick={() => setSection('tasbih')}
          >
            السبحة
            {tasbih.totalToday > 0 ? (
              <span className="chip-count">
                <Num>{toArabicDigits(tasbih.totalToday)}</Num>
              </span>
            ) : null}
          </button>
        </div>
      </header>

      {section === 'tasbih' ? (
        <div className="tasbih-wrap">
          <div className="chips">
            {TASBIH_PRESETS.map((preset) => {
              const done = (tasbih.counts[preset.id] ?? 0) >= preset.target
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`chip${!freeMode && presetId === preset.id ? ' active' : ''}`}
                  onClick={() => {
                    setFreeMode(false)
                    setPresetId(preset.id)
                  }}
                >
                  {preset.phrase.length > 26 ? `${preset.phrase.slice(0, 26)}…` : preset.phrase}
                  {done ? ' ✓' : ''}
                </button>
              )
            })}
            <button
              type="button"
              className={`chip${freeMode ? ' active' : ''}`}
              onClick={() => setFreeMode(true)}
            >
              تسبيح مفتوح
            </button>
          </div>

          <article className="card tasbih-card">
            <p className="tasbih-phrase">{freeMode ? 'اذكر الله بما تحب' : activePreset.phrase}</p>
            {!freeMode ? <p className="muted small tasbih-note">{activePreset.note}</p> : null}

            <button
              type="button"
              className={`tasbih-orb${targetCount > 0 && currentBeadCount >= targetCount ? ' done' : ''}`}
              onClick={tapTasbih}
              aria-label="اضغط للتسبيح"
            >
              <svg className="tasbih-ring" viewBox="0 0 180 180" aria-hidden="true">
                <circle className="tasbih-ring-bg" cx="90" cy="90" r="78" />
                <circle
                  className="tasbih-ring-fg"
                  cx="90"
                  cy="90"
                  r="78"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference * (1 - (freeMode ? (currentBeadCount % 33) / 33 : progressRatio))}
                />
              </svg>
              <span className="tasbih-count">
                <Num>{toArabicDigits(currentBeadCount)}</Num>
              </span>
              <span className="tasbih-target">
                {freeMode ? (
                  'تسبيح حر'
                ) : currentBeadCount >= targetCount ? (
                  '✓ أتممت العدد'
                ) : (
                  <>
                    من <Num>{toArabicDigits(targetCount)}</Num>
                  </>
                )}
              </span>
            </button>

            <div className="tasbih-actions">
              <button type="button" className="ghost-button small" onClick={resetCurrentTasbih}>
                تصفير الذكر
              </button>
              {!freeMode ? (
                <button type="button" className="primary small" onClick={nextPreset}>
                  الذكر اللي بعده
                </button>
              ) : null}
            </div>

            <p className="muted small tasbih-total">
              مجموع تسبيحك اليوم: <Num>{toArabicDigits(tasbih.totalToday)}</Num>
            </p>
          </article>
        </div>
      ) : (
        <>
          <input
            className="input"
            style={{ width: '100%' }}
            value={query}
            placeholder="دوّر في الأدعية والأذكار…"
            onChange={(e) => setQuery(e.target.value)}
          />

          {!query.trim() ? (
            <div className="chips">
              {categories.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`chip${current?.id === entry.id ? ' active' : ''}`}
                  onClick={() => setActive(entry.id)}
                >
                  {entry.title}
                </button>
              ))}
            </div>
          ) : null}

          <ul className="dua-list">
            {displayedItems.map(({ key, categoryTitle, item }) => {
              const target = item.repeat && item.repeat > 1 ? item.repeat : 0
              const cur = duaCounts[key] ?? 0
              const finished = target > 0 && cur >= target
              return (
                <li key={key} className={`card${finished ? ' dua-done' : ''}`}>
                  {query.trim() ? <span className="muted small">{categoryTitle}</span> : null}
                  <p className="card-body">
                    {highlightSegments(item.text, query).map((part, partIndex) =>
                      part.match ? (
                        <mark key={partIndex} className="library-hit">
                          {part.text}
                        </mark>
                      ) : (
                        <span key={partIndex}>{part.text}</span>
                      )
                    )}
                  </p>
                  <div className="card-foot">
                    <span className="ref">{item.ref}</span>
                    <div className="row">
                      {target > 0 ? (
                        <button
                          type="button"
                          className={`dua-counter${finished ? ' done' : ''}`}
                          onClick={() => tapDuaCounter(key, target)}
                          title="اضغط للعدّ"
                        >
                          {finished ? (
                            <>✓ تم ({count(target, true)})</>
                          ) : (
                            <>
                              <Num>{toArabicDigits(cur)}</Num> من <Num>{toArabicDigits(target)}</Num>
                            </>
                          )}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() =>
                          setCardPayload({
                            kind: 'dua',
                            text: item.text,
                            reference: item.ref
                          })
                        }
                      >
                        بطاقة
                      </button>
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() => void copyDua(key, item.text, item.ref)}
                      >
                        {copiedKey === key ? 'اتنسخ ✓' : 'نسخ'}
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
            {displayedItems.length === 0 ? (
              <li>
                <EmptyState title="مفيش دعاء بالكلمة دي" hint="جرّب كلمة أقصر أو امسح البحث." />
              </li>
            ) : null}
          </ul>
        </>
      )}
      {cardPayload ? <ShareCard payload={cardPayload} cityTimeZone={cityTimeZone} onClose={() => setCardPayload(null)} /> : null}
    </section>
  )
}
