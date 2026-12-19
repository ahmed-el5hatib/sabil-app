import { useCallback, useEffect, useRef, useState } from 'react'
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
 * رقم الآية (نوع end) بيفضل عنصر لوحده بعد آخر كلمة، زي المطبوعة: مدالية
 * مستقلة بفراغ واضح حواليها. قبل كده كان بيتلزق بكلمة آخر آية فكان بيقع
 * جوه حروفها بدل ما يبقى في آخر السطر.
 */
function groupLine(words: QcfWord[]): QcfWord[] {
  return words.map((word) => ({ ...word }))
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
  const frame = useRef<HTMLDivElement | null>(null)
  const corrections = useRef(0)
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
      corrections.current = 0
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

  // الارتفاع مش كفاية: على شاشة ضيقة السطر بيطلع أوسع من الإطار وأول وآخر
  // كلمة بيتقصّوا. بنقيس أوسع سطر من حدود كلماته الفعلية (مش scrollWidth، لأن
  // الفايض في RTL بيتطلّع بره الصندوق من غير ما يتحسب) ونصغّر بنسبة الفرق.
  const fitWidth = useCallback(() => {
    const element = frame.current
    if (!element) return
    const inner = element.clientWidth - 20
    if (inner <= 0) return
    let widest = 0
    for (const line of element.querySelectorAll<HTMLElement>('.qcf-line')) {
      if (!line.children.length) continue
      let minLeft = Infinity
      let maxRight = -Infinity
      for (const word of line.children) {
        const rect = word.getBoundingClientRect()
        if (rect.left < minLeft) minLeft = rect.left
        if (rect.right > maxRight) maxRight = rect.right
      }
      const width = maxRight - minLeft
      if (width > widest) widest = width
    }
    if (!widest) return
    // المطبوعة بتبرّر كل سطر على عرض الصفحة كامل: بنكبّر أو بنصغّر بنسبة الفرق
    // لحد ما أوسع سطر يملا الإطار بالظبط (مش بنصغّر بس).
    const ratio = inner / widest
    if (ratio > 0.995 && ratio < 1.005) return
    if (corrections.current >= 4) return
    corrections.current += 1
    setSize((current) => Math.max(8, Math.min(60, current * ratio * 0.999)))
  }, [])

  // شريط رأس السورة: المطبوعة شريط عريض قصير — ٠٫٨٣٧ من عرض الصفحة،
  // وارتفاعه ٠٫١١٩ من كتلة النص (مقاسين على light/p1.png و p2.png من
  // الطبعة المثبَّتة). الرسمة نفسها نسبتها ٣٫٤٥:١ مش ١٠٫٤:١، فتكبير الخط
  // لوحده بيدي شريط طويل زيادة، وبنحل الفرق بتحجيم رأسي.
  // هوامش الصفحة زي المطبوعة: أول حبر عند ٣٠٫٦٪ من ارتفاع الصفحة وآخر حبر
  // عند ٧١٫٥٪ (مقاسين على light/p1.png). قبل كده كان ١٣٫٢٪ من العرض = ~٧٪.
  // هوامش الطبعة مقاسة على صفحات كاملة (٣، ٤، ٥، ١٠٠، ٣٠٠): الحبر من
  // ١٣٫١٪ لـ٨٦٫٧٪ رأسيًا ومن ٤٫٥٪ لـ٩٦٪ أفقيًا. صفحة ١ مش مرجع هامش:
  // دي صفحة فاتحة مزخرفة ومحتواها قصير، فنسبة أول حبر فيها مكان محتواها.
  const MARGIN_TOP = 0.131
  const MARGIN_BOTTOM = 0.133
  const MARGIN_SIDE = 0.045
  const fitHeader = useCallback(() => {
    const frameEl = frame.current
    const pageEl = box.current
    if (!frameEl || !pageEl) return
    const pageW = pageEl.clientWidth
    const frameH = frameEl.clientHeight
    if (pageW <= 0 || frameH <= 0) return
    // الهوامش من ارتفاع الصفحة نفسه (مش من العرض زي النسبة القديمة)
    const pageH = pageEl.offsetHeight || pageEl.clientHeight
    if (pageH > 0) {
      pageEl.style.paddingTop = `${(MARGIN_TOP * pageH).toFixed(1)}px`
      pageEl.style.paddingBottom = `${(MARGIN_BOTTOM * pageH).toFixed(1)}px`
      pageEl.style.paddingLeft = `${(MARGIN_SIDE * pageEl.clientWidth).toFixed(1)}px`
      pageEl.style.paddingRight = `${(MARGIN_SIDE * pageEl.clientWidth).toFixed(1)}px`
    }
    const lineSlot = frameH / QCF_LINES_PER_PAGE
    const lines = frameEl.querySelectorAll<HTMLElement>('.qcf-line')
    if (lines.length < QCF_LINES_PER_PAGE) {
      frameEl.style.justifyContent = 'flex-start'
      for (const line of lines) {
        line.style.height = `${lineSlot.toFixed(1)}px`
        line.style.alignItems = 'center'
      }
    } else {
      frameEl.style.justifyContent = 'space-between'
      for (const line of lines) {
        line.style.height = ''
        line.style.alignItems = ''
      }
    }
    const band = frameEl.querySelector<HTMLElement>('.qcf-band')
    const header = band?.querySelector<HTMLElement>('.qcf-surah_header')
    if (!band || !header) return
    band.style.width = `${(0.837 * pageW).toFixed(1)}px`
    band.style.height = `${lineSlot.toFixed(1)}px`
    const glyph = (header.textContent ?? '').trim()
    if (!glyph) return
    const family = getComputedStyle(header).fontFamily || 'QCF4_QBSML'
    const canvas = document.createElement('canvas')
    canvas.width = 1800
    canvas.height = 1000
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    ctx.font = `100px ${family}`
    ctx.fillStyle = '#000'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(glyph, 120, 800)
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let minX = 1e9
    let maxX = -1
    for (let y = 0; y < canvas.height; y += 1) {
      for (let x = 0; x < canvas.width; x += 1) {
        if (px[(y * canvas.width + x) * 4 + 3] > 40) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
        }
      }
    }
    if (maxX < 0) return
    const inkW = maxX - minX + 1
    header.style.fontSize = `${((100 * (0.35 * pageW)) / inkW).toFixed(2)}px`
    header.style.lineHeight = '1'
    header.style.transform = ''
  }, [])

  // القياس لازم يتكرر: مرة بعد الرسم، ومرة تانية بعد ما خط الصفحة يتطبق فعلاً
  // (قبل كده السطور بتتقاس بخط بديل فبتطلع من غير فايض)، وكل مرة الإطار يتغيّر.
  useEffect(() => {
    if (!ready) return
    let cancelled = false
    const run = (): void => {
      if (cancelled) return
      fitWidth()
      fitHeader()
    }
    const frameEl = frame.current
    run()
    const raf = requestAnimationFrame(() => requestAnimationFrame(run))
    let observer: ResizeObserver | null = null
    if (frameEl) {
      observer = new ResizeObserver(run)
      observer.observe(frameEl)
    }
    const timer = window.setTimeout(() => {
      corrections.current = 0
      run()
    }, 350)
    void document.fonts.ready.then(() => {
      corrections.current = 0
      run()
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
      observer?.disconnect()
    }
  }, [ready, page, fitWidth, fitHeader])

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
      <div className="qcf-frame" ref={frame}>
        {data.lines.map((line) => (
          <div className="qcf-line" key={line.line}>
            {line.words.length === 1 && line.words[0].type === 'surah_header' ? (
              <div
                className="qcf-band"
                style={{
                  width: '83.7%',
                  height: '4%',
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'inherit'
                }}
              >
                <svg
                  viewBox="0 0 1000 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                >
                  <rect x="3" y="3" width="994" height="94" rx="12" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.7" />
                  <rect x="12" y="11" width="976" height="78" rx="8" fill="none" stroke="currentColor" strokeWidth="0.9" opacity="0.45" />
                  <path d="M30 50 l14 -14 l14 14 l-14 14 z" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.6" />
                  <path d="M970 50 l-14 -14 l-14 14 l14 14 z" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.6" />
                  <circle cx="30" cy="50" r="3" fill="currentColor" opacity="0.5" />
                  <circle cx="970" cy="50" r="3" fill="currentColor" opacity="0.5" />
                  <path d="M58 50 h60 M882 50 h60" stroke="currentColor" strokeWidth="0.9" opacity="0.35" />
                </svg>
                <span
                  className="qcf-w qcf-surah_header"
                  style={{ fontFamily: `'${line.words[0].font ?? data.font}', 'Amiri Quran', serif`, position: 'relative' }}
                >
                  {line.words[0].char ?? ''}
                </span>
              </div>
            ) : null}
            {groupLine(line.words).map((word, i) => {
              if (word.type === 'surah_header') return null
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
                  style={{
                    fontFamily: `'${word.font ?? data.font}', 'Amiri Quran', serif`,
                    marginInlineStart: word.type === 'end' ? '0.2em' : undefined
                  }}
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
