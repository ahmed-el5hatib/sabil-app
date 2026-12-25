import { useEffect, useRef, useState } from 'react'
import { copyTextUniversal } from '../../../shared/companion'
import { arabicError, countSentence, fromArabicDigits, pageNumber, percentLabel, positionNumber } from '../lib/format'
import { khatmaProgress, splitPages } from '../../../shared/khatma'
import { countPhrase, PAGE_FORMS, PART_FORMS, toArabicDigits } from '../../../shared/numerals'
import { QCF_PAGE_COUNT } from '../../../shared/qcf4'
import { Num } from './Num'

/** خمسة أجزاء كانت الافتراضي، و«٥» بتتقري «٠» على المقاس الصغير. الشهر هو النية الغالبة. */
const DEFAULT_PARTS = 30
const KHATMA_PAGES = QCF_PAGE_COUNT

interface Part {
  id: string
  name: string
  fromPage: number
  toPage: number
  read: number[]
}

interface Khatma {
  id: string
  name: string
  createdAt: number
  totalPages: number
  parts: Part[]
}

export default function KhatmaScreen({ onOpenPage }: { onOpenPage?: (page: number) => void }): React.JSX.Element {
  const [khatmas, setKhatmas] = useState<Khatma[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [parts, setParts] = useState('')
  const [code, setCode] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [paste, setPaste] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = async (keep?: string | null): Promise<void> => {
    try {
      const next = (await window.sabil.khatmas()) as Khatma[]
      setKhatmas(next ?? [])
      const wanted = keep ?? selected
      setSelected(wanted && next.some((entry) => entry.id === wanted) ? wanted : (next[0]?.id ?? null))
      setError(null)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const khatma = khatmas.find((entry) => entry.id === selected) ?? null
  const progress = khatma ? khatmaProgress(khatma) : { read: 0, total: 0, percent: 0, complete: false }
  const read = progress.read
  // نفس الحساب اللي الختمة بتعمله فعلًا، عشان اللي مكتوب جنب الحقل هو اللي هيطلع.
  const plannedParts = Math.min(60, Math.max(1, fromArabicDigits(parts) || DEFAULT_PARTS))
  const plannedSizes = splitPages(KHATMA_PAGES, plannedParts).map((range) => range.toPage - range.fromPage + 1)
  const perPartLow = Math.min(...plannedSizes)
  const perPartHigh = Math.max(...plannedSizes)

  const create = async (): Promise<void> => {
    try {
      const created = (await window.sabil.khatmaCreate(name.trim() || 'ختمة', plannedParts, [])) as {
        khatmas: Khatma[]
      }
      setName('')
      setParts('')
      setKhatmas(created.khatmas)
      setSelected(created.khatmas[0]?.id ?? null)
      setNote(null)
      setError(null)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const removeKhatma = async (id: string): Promise<void> => {
    try {
      const res = (await window.sabil.khatmaDelete(id)) as { khatmas: Khatma[] }
      const next = res.khatmas ?? []
      setKhatmas(next)
      setSelected(next[0]?.id ?? null)
      setCode(null)
      setNote('اتمسحت الختمة.')
      setError(null)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const nextUnreadPage = (part: Part): number | null => {
    for (let p = part.fromPage; p <= part.toPage; p++) {
      if (!part.read.includes(p)) return p
    }
    return null
  }

  const markNext = async (part: Part): Promise<void> => {
    if (!khatma) return
    const next = nextUnreadPage(part)
    if (!next) {
      setNote('الجزء ده خلص.')
      return
    }
    try {
      const data = (await window.sabil.khatmaPage(khatma.id, part.id, next, true)) as { khatmas: Khatma[] }
      setKhatmas(data.khatmas)
      setNote(`اتعلّمت صفحة ${pageNumber(next)}.`)
      setError(null)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const createPreset = async (presetName: string, presetParts: number): Promise<void> => {
    try {
      const created = (await window.sabil.khatmaCreate(presetName, presetParts, [])) as { khatmas: Khatma[] }
      setKhatmas(created.khatmas)
      setSelected(created.khatmas[0]?.id ?? null)
      setNote(`اتعملت ${presetName}.`)
      setError(null)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const markMany = async (part: Part, amount: number): Promise<void> => {
    if (!khatma) return
    const unread: number[] = []
    for (let p = part.fromPage; p <= part.toPage && unread.length < amount; p++) {
      if (!part.read.includes(p)) unread.push(p)
    }
    if (unread.length === 0) {
      setNote('الجزء ده خلص.')
      return
    }
    try {
      let latest = khatmas
      for (const p of unread) {
        const res = (await window.sabil.khatmaPage(khatma.id, part.id, p, true)) as { khatmas: Khatma[] }
        latest = res.khatmas
      }
      setKhatmas(latest)
      setNote(`اتعلّمت لحد صفحة ${pageNumber(unread[unread.length - 1])}.`)
      setError(null)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const unmarkLast = async (part: Part): Promise<void> => {
    if (!khatma || part.read.length === 0) return
    const last = part.read[part.read.length - 1]
    try {
      const data = (await window.sabil.khatmaPage(khatma.id, part.id, last, false)) as { khatmas: Khatma[] }
      setKhatmas(data.khatmas)
      setNote(`اتشالت علامة صفحة ${pageNumber(last)}.`)
      setError(null)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const showCode = async (part: Part): Promise<void> => {
    if (!khatma) return
    try {
      const value = (await window.sabil.khatmaCode(khatma.id, part.id)) as string | null
      setCode(value)
      setCopied(false)
      setNote(
        value
          ? `كود الجزء ${pageNumber(part.fromPage)}–${pageNumber(part.toPage)}: ${positionNumber(value.length)} حرف.`
          : null
      )
      setError(null)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const copyCode = async (): Promise<void> => {
    if (!code) return
    const ok = await copyTextUniversal(code)
    if (ok) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } else {
      setError('مقدرناش ننسخ الكود تلقائياً. حدّده وانسخه يدوي.')
    }
  }

  const applyCode = async (): Promise<void> => {
    if (!khatma || !paste.trim()) return
    try {
      const result = (await window.sabil.khatmaApply(khatma.id, paste.trim())) as {
        error: string | null
        khatmas: Khatma[]
      }
      setKhatmas(result.khatmas)
      setPaste('')
      if (result.error) {
        setError(result.error)
        setNote(null)
      } else {
        setError(null)
        setNote('اتسجّل اللي في الكود على الجزء اللي بيخصه.')
      }
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const totalLabels = khatma
    ? countSentence([
        { value: read, feminine: true },
        { value: khatma.totalPages, feminine: true }
      ])
    : null

  return (
    <section className="page khatma">
      <header className="page-head">
        <div>
          <h1 className="display">ختمة</h1>
          <p className="muted">
            الختمة بتتقسم على أجزاء، وكل جزء ليه كود تبعته لصاحبه ويرجّعه لك. مفيش سيرفر: اللي بيتسجّل هو اللي اتعلّم
            بس.
          </p>
        </div>
      </header>

      {error ? <p className="notice error">{error}</p> : null}

      <div className="khatma-presets" aria-label="خطط ختمة جاهزة">
        <span className="muted small">خطط جاهزة:</span>
        {/* الترتيب من الأقصر للأطول، والوحدة واحدة: أجزاء — زي اللي الختمة بتقسمه فعلًا. */}
        <button type="button" className="chip" onClick={() => void createPreset('ختمة أسبوع', 7)}>
          أسبوع ({countPhrase(7, PART_FORMS)})
        </button>
        <button type="button" className="chip" onClick={() => void createPreset('ختمة أسبوعين', 14)}>
          أسبوعين ({countPhrase(14, PART_FORMS)})
        </button>
        <button type="button" className="chip" onClick={() => void createPreset('ختمة شهر', 30)}>
          شهر ({countPhrase(30, PART_FORMS)})
        </button>
        <button type="button" className="chip" onClick={() => void createPreset('ختمة شهرين', 60)}>
          شهرين ({countPhrase(60, PART_FORMS)})
        </button>
      </div>

      <div className="khatma-new">
        <input ref={nameRef} value={name} placeholder="اسم الختمة" onChange={(event) => setName(event.target.value)} />
        <label className="muted small">
          عدد الأجزاء
          <input
            className="parts-input"
            value={parts}
            placeholder={toArabicDigits(DEFAULT_PARTS)}
            onChange={(event) => setParts(event.target.value)}
          />
        </label>
        <button type="button" className="primary small" onClick={() => void create()}>
          ابدأ ختمة
        </button>
      </div>

      <p className="muted small khatma-plan">
        {countPhrase(plannedParts, PART_FORMS)} ·{' '}
        {perPartLow === perPartHigh ? (
          <>{countPhrase(perPartLow, PAGE_FORMS)} للجزء</>
        ) : (
          <>
            <Num>{toArabicDigits(perPartLow)}</Num>–<Num>{toArabicDigits(perPartHigh)}</Num> صفحة للجزء
          </>
        )}
      </p>

      {khatmas.length === 0 ? (
        <div className="empty-card">
          <h2 className="card-title">إيه الختمة؟</h2>
          <p>
            المصحف <Num>٦٠٤</Num> صفحة. اكتب اسم الختمة وعدد الأجزاء، والتطبيق يقسّم الصفحات بينهم بالتساوي، ويطلع لكل
            جزء كود تبعته لصاحبه.
          </p>
        </div>
      ) : (
        <>
          <div className="khatma-tabs-head">
            <p className="muted small khatma-label">ختماتك</p>
            {khatma ? (
              <button type="button" className="link" onClick={() => void removeKhatma(khatma.id)}>
                امسح الختمة
              </button>
            ) : null}
          </div>
          <div className="khatma-tabs" role="tablist">
            {khatmas.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`chip${entry.id === selected ? ' active' : ''}`}
                role="tab"
                aria-selected={entry.id === selected}
                onClick={() => {
                  setSelected(entry.id)
                  setCode(null)
                  setNote(null)
                }}
              >
                {entry.name}
              </button>
            ))}
          </div>

          {khatma && totalLabels ? (
            <>
              <div className="khatma-total">
                <span>
                  اتقرأ <Num>{totalLabels[0]}</Num> من <Num>{totalLabels[1]}</Num> صفحة (
                  <Num>{percentLabel((read / khatma.totalPages) * 100)}</Num>)
                </span>
                <span className="part-bar">
                  <span style={{ width: `${progress.percent}%` }} />
                </span>
              </div>
              {progress.complete ? (
                <div className="khatma-done">
                  <strong>تمّت الختمة — تقبّل الله</strong>
                  <span className="muted small">
                    كل <Num>{pageNumber(khatma.totalPages)}</Num> صفحة اتقرأت. تقدر تبدأ ختمة جديدة من فوق، أو تسيب دي
                    زي ما هي في السجل.
                  </span>
                  <button
                    type="button"
                    className="ghost-button small"
                    onClick={() => {
                      setParts(toArabicDigits(khatma.parts.length))
                      setName('')
                      setNote('عدد الأجزاء جاهز. اكتب اسم الختمة الجديدة واضغط «ابدأ ختمة».')
                      nameRef.current?.focus()
                    }}
                  >
                    ختمة جديدة بنفس العدد
                  </button>
                </div>
              ) : null}
              <ul className="khatma-parts">
                {khatma.parts.map((part) => {
                  const total = part.toPage - part.fromPage + 1
                  const percent = Math.round((part.read.length / total) * 100)
                  const [partReadLabel, partTotalLabel] = countSentence([
                    { value: part.read.length, feminine: true },
                    { value: total, feminine: true }
                  ])
                  const currentPage = nextUnreadPage(part) ?? part.toPage
                  return (
                    <li key={part.id}>
                      <div className="part-head">
                        <span className="part-name">{part.name}</span>
                        <span className="muted small">
                          صفحة <Num>{`${pageNumber(part.fromPage)}–${pageNumber(part.toPage)}`}</Num>
                        </span>
                        <span className="muted small">
                          <Num>{partReadLabel}</Num> من <Num>{partTotalLabel}</Num>
                        </span>
                      </div>
                      <div className="part-bar">
                        <span style={{ width: `${percent}%` }} />
                      </div>
                      <div className="part-actions">
                        <button type="button" className="ghost-button small" onClick={() => void markNext(part)}>
                          علّمت صفحة
                        </button>
                        {total - part.read.length >= 2 ? (
                          <button type="button" className="ghost-button small" onClick={() => void markMany(part, 5)}>
                            +خمس صفحات
                          </button>
                        ) : null}
                        {part.read.length > 0 ? (
                          <button type="button" className="ghost-button small" onClick={() => void unmarkLast(part)}>
                            تراجع
                          </button>
                        ) : null}
                        {onOpenPage ? (
                          <button type="button" className="ghost-button small" onClick={() => onOpenPage(currentPage)}>
                            افتح في المصحف
                          </button>
                        ) : null}
                        <button type="button" className="ghost-button small" onClick={() => void showCode(part)}>
                          كود الجزء
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>

              {code ? (
                <div className="code-box">
                  <textarea readOnly value={code} rows={3} onFocus={(event) => event.currentTarget.select()} />
                  <button type="button" className="ghost-button small" onClick={() => void copyCode()}>
                    {copied ? 'اتنسخ' : 'انسخ'}
                  </button>
                </div>
              ) : null}

              <div className="import-box">
                <h3 className="card-title">وصلك كود من حد؟</h3>
                <textarea
                  value={paste}
                  rows={3}
                  placeholder="الصق كود الختمة هنا (بيبدأ بـ «سبيل-ختمة:»)"
                  onChange={(event) => setPaste(event.target.value)}
                />
                <button type="button" className="primary small" onClick={() => void applyCode()}>
                  سجّل اللي في الكود
                </button>
              </div>
            </>
          ) : null}
        </>
      )}

      {note ? <p className="muted small">{note}</p> : null}
    </section>
  )
}
