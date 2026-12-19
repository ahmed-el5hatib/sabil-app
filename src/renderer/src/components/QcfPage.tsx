import { useEffect, useRef, useState } from 'react'
import type { QcfPage as QcfPageData, QcfWord } from '../../../shared/qcf4'
import { QCF_LINES_PER_PAGE, parseQcfVerseKey } from '../../../shared/qcf4'
import { loadQcfPage } from '../lib/qcf4-pages'
import { ensureFont } from '../lib/qcf4-fonts'

/**
 * صفحة مصحف المدينة بخطوط QCF4.
 *
 * الرسمة هي رسمة المصحف المطبوعة نفسها: كل كلمة حرف واحد في خط الصفحة،
 * والسطور ١٥ سطر زي الطبعة. مفيش هنا أي تنسيق نص — عشان كده ما ينفعش
 * «تشكيل يتقفل» ولا «تباعد يتغيّر»: الرسمة واحدة.
 *
 * اللي بنعمله: بنكبّر الصفحة كلها (fontScale)، وبنعرف كل كلمة لآيتها من
 * verse_key عشان الضغط عليها يفتح لوحة الآية زي ما هي.
 */

/**
 * رقم الآية (نوع end) بيتلزق بآخر كلمة في آيتها بدل ما يبقى عنصر لوحده،
 * وإلا التوزيع بيفصله عن كلمته ويحطه في نص السطر.
 */
function groupLine(words: QcfWord[]): QcfWord[] {
  const out: QcfWord[] = []
  for (const word of words) {
    if (word.type === 'end' && out.length > 0) {
      const last = out[out.length - 1]
      out[out.length - 1] = { ...last, char: `${last.char ?? ''}${word.char ?? ''}` }
      continue
    }
    out.push({ ...word })
  }
  return out
}

export default function QcfPage({
  page,
  paper,
  fontScale,
  selectedAyah,
  reflectionKeys,
  onSelectAyah
}: {
  page: number
  paper: string
  fontScale: number
  selectedAyah: { sura: number; aya: number } | null
  reflectionKeys: Set<string>
  onSelectAyah: (sura: number, aya: number) => void
}): React.JSX.Element {
  const box = useRef<HTMLDivElement | null>(null)
  const [data, setData] = useState<QcfPageData | null>(null)
  const [ready, setReady] = useState(false)
  const [size, setSize] = useState(26)

  // الخطوط مش جوه الحزمة: بنتأكد من خط الصفحة (وخط رأس السورة لو موجود)
  // قبل الرسم. لو ناقص بيتحمّل من الشبكة مرة واحدة وبيتخزن على الجهاز.
  useEffect(() => {
    let live = true
    setData(null)
    setReady(false)
    void loadQcfPage(page).then(async (p) => {
      if (!live || !p) return
      setData(p)
      const families = new Set<string>([p.font])
      for (const line of p.lines) {
        for (const word of line.words) if (word.font) families.add(word.font)
      }
      const results = await Promise.all([...families].map((f) => ensureFont(f)))
      if (live) setReady(results.every(Boolean))
    })
    return () => {
      live = false
    }
  }, [page])

  // مقاس الصفحة: ١٥ سطر لازم يملاوا الارتفاع المتاح. الـ١٫٧٢ هو ارتفاع السطر
  // في خطوط QCF4 نسبةً لحجم الخط (مقاس على رندر حقيقي).
  useEffect(() => {
    const element = box.current
    if (!element) return
    const fit = (): void => {
      const available = element.clientHeight
      if (!available || available < 80) return
      const next = available / QCF_LINES_PER_PAGE / 1.72
      setSize(Math.max(10, Math.min(46, next)))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(element)
    return () => ro.disconnect()
    // ready لازم تكون في التبعيات: قبل ما الخط يجهز الصندوق بتبقى فيه رسالة
    // «بيتفتح…» بارتفاع صغير، فالمقاس بيتحسب عليه ويفضل صغير بعد ما الصفحة تظهر.
  }, [data, ready])

  const selectedKey = selectedAyah ? `${selectedAyah.sura}:${selectedAyah.aya}` : null

  if (!data || !ready) {
    return (
      <div className="qcf-page qcf-loading" ref={box} data-paper={paper}>
        <span className="muted small">بيتفتح…</span>
      </div>
    )
  }

  return (
    <div
      className="qcf-page"
      data-paper={paper}
      ref={box}
      style={{ fontSize: `${(size * fontScale).toFixed(2)}px` }}
      aria-label={`صفحة ${page}`}
    >
      <div className="qcf-frame">
        {data.lines.map((line) => (
          <div className="qcf-line" key={line.line}>
            {groupLine(line.words).map((word, i) => {
              const key = word.verse_key ?? null
              const parsed = parseQcfVerseKey(word.verse_key)
              const isSelected = Boolean(key && selectedKey && key === selectedKey)
              const hasNote = Boolean(
                parsed && reflectionKeys.has(`${parsed.sura}:${parsed.aya}`)
              )
              return (
                <span
                  key={`${line.line}-${i}`}
                  className={`qcf-w qcf-${word.type}${isSelected ? ' sel' : ''}${hasNote ? ' note' : ''}`}
                  style={{ fontFamily: `'${word.font ?? data.font}', 'Amiri Quran', serif` }}
                  data-verse={key ?? undefined}
                  onClick={() => {
                    if (parsed) onSelectAyah(parsed.sura, parsed.aya)
                  }}
                >
                  {word.char ?? ''}
                </span>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
