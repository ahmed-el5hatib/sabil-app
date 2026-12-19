import { useCallback, useEffect, useRef, useState } from 'react'
import type { QcfPage as QcfPageData, QcfWord } from '../../../shared/qcf4'
import { QCF_LINES_PER_PAGE, parseQcfVerseKey } from '../../../shared/qcf4'
import { loadQcfPage } from '../lib/qcf4-pages'
// عرض كل سطر في الطبعة كنسبة من عرض الصفحة، مقاس من صورة المرجع لكل صفحة.
// الطبعة بتبرّر السطور بالتمديد: السطر القصير بتتوزع مسافته الزيادة على
// فراغاته لحد ما يوصل عرض السطر المطبوع. من غير الرقم ده بنرسم السطور
// بعرضها الطبيعي فتبقى أضيق من الطبعة (١٢٪ في صفحة الفاتحة).
import lineWidths from '../../../shared/content/qcf4/lines.json'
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

/**
 * صفحة الطبعة ١٤٠٠×٢٠١٧. الصندوق لازم يبقى بنفس النسبة، والهوامش تتحسب منه
 * هو مش من المساحة المتاحة (على الديسكتوب المساحة أطول وأعرض من الصفحة).
 * الأرقام مقاسة على صفحات كاملة من الطبعة المثبَّتة (٣، ٤، ٥، ١٠٠، ٣٠٠):
 * الحبر من ١٣٫١٪ لـ٨٦٫٧٪ رأسيًا ومن ٤٫٥٪ لـ٩٦٪ أفقيًا، وثابتة على الخمسة.
 * صفحة ١ مش مرجع هامش: دي صفحة فاتحة مزخرفة ومحتواها قصير، فنسبة أول حبر
 * فيها (٣٠٫٦٪) هي مكان محتواها في نص الصفحة مش هامش الطبعة.
 */
const PAGE_RATIO = 1400 / 2017
/**
 * تباعد السطور في الطبعة مش واحد على كل الصفحات: الصفحة الكاملة بتضغط ١٥
 * سطر في ٧٣٫٦٪ من ارتفاع الصفحة (٠٫٠٤٩١ للسطر)، لكن الصفحة القصيرة زي ١ و٢
 * بتسيب تباعدها الطبيعي ٠٫٠٥٢٥ — مقاس على p1 و p2. لو استخدمنا تباعد
 * الصفحة الكاملة على صفحة قصيرة الخط بيطلع أصغر من الطبعة بـ٧٪.
 */
const SHORT_PAGE_PITCH = 0.0525
const MARGIN_TOP = 0.131
const MARGIN_BOTTOM = 0.133
const MARGIN_SIDE = 0.03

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
  // آخر ارتفاع إطار اتظبط عليه المقاس. من غيره كل لفة كانت بترجّع المقاس
  // للأساس وتمسح اللي fitWidth ظبطه، فالسطر ما كانش بيوصل لعرض الصفحة أبدًا.
  const lastFrameH = useRef(0)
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

  // الصفحة بنسبة الطبعة جوه المساحة المتاحة، والهوامش من الصندوق ده، والمقاس
  // من ارتفاع الإطار بعد الهوامش. الترتيب هو الإصلاح: قبل كده الهوامش كانت
  // بتتحط على صندوق ارتفاعه = المساحة المتاحة كلها، والمقاس كان بيتحسب قبلها،
  // فـ١٥ سطر كانوا بيطفحوا الإطار على الديسكتوب.
  const layout = useCallback(() => {
    const boxEl = box.current
    const host = boxEl?.parentElement
    if (!boxEl || !host) return
    const hostW = host.clientWidth
    const hostH = host.clientHeight
    if (hostW < 40 || hostH < 80) return
    const pageW = Math.min(hostW, hostH * PAGE_RATIO)
    const pageH = pageW / PAGE_RATIO
    boxEl.style.flex = '0 0 auto'
    // لو العرض هو اللي حدّد المقاس، الإطار بيبقى أقصر من المساحة: نوسّطه
    boxEl.style.margin = 'auto'
    boxEl.style.width = `${pageW.toFixed(1)}px`
    boxEl.style.height = `${pageH.toFixed(1)}px`
    boxEl.style.paddingTop = `${(MARGIN_TOP * pageH).toFixed(1)}px`
    boxEl.style.paddingBottom = `${(MARGIN_BOTTOM * pageH).toFixed(1)}px`
    boxEl.style.paddingLeft = `${(MARGIN_SIDE * pageW).toFixed(1)}px`
    boxEl.style.paddingRight = `${(MARGIN_SIDE * pageW).toFixed(1)}px`
    const frameEl = frame.current
    const frameH = frameEl?.clientHeight ?? 0
    if (frameH < 60) return
    // الـ١٫٧٢ ارتفاع السطر في خطوط QCF4 نسبةً لحجم الخط (مقاس على رندر حقيقي).
    if (Math.abs(frameH - lastFrameH.current) < 0.5) return
    lastFrameH.current = frameH
    corrections.current = 0
    const count = frameEl?.querySelectorAll('.qcf-line').length ?? 0
    const slot = count > 0 && count < QCF_LINES_PER_PAGE
      ? SHORT_PAGE_PITCH * pageH
      : frameH / QCF_LINES_PER_PAGE
    const target = Math.max(8, Math.min(46, slot / 1.72))
    setSize(target)
  }, [])

  useEffect(() => {
    const host = box.current?.parentElement
    if (!host) return
    const fit = (): void => {
      corrections.current = 0
      layout()
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(host)
    return () => ro.disconnect()
    // ready لازم تكون في التبعيات: قبل ما الخط يجهز الصندوق بتبقى فيه رسالة
    // «بيتفتح…» بارتفاع صغير، فالمقاس بيتحسب عليه ويفضل صغير بعد ما الصفحة تظهر.
  }, [layout, data, ready])

  // الارتفاع مش كفاية: على شاشة ضيقة السطر بيطلع أوسع من الإطار وأول وآخر
  // كلمة بيتقصّوا. بنقيس أوسع سطر من حدود كلماته الفعلية (مش scrollWidth، لأن
  // الفايض في RTL بيتطلّع بره الصندوق من غير ما يتحسب) ونصغّر بنسبة الفرق.
  const fitWidth = useCallback(() => {
    const element = frame.current
    if (!element) return
    const inner = element.clientWidth - 4
    if (inner <= 0) return
    // الهدف أوسع سطر في الطبعة على الصفحة دي، مش عرض الإطار: الإطار أوسع من
    // كتلة الطبعة، وتمديد السطر عليه بيكبّر الخط عن خط المطبوعة.
    const pageEl = box.current
    const share = pageEl ? (pageWidths as Record<string, number>)[String(page)] : undefined
    const target = share && pageEl ? Math.min(inner, share * pageEl.clientWidth) : inner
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
    const ratio = target / widest
    if (ratio > 0.995 && ratio < 1.005) return
    if (corrections.current >= 4) return
    corrections.current += 1
    // السقف الرأسي: مهما طلبت العرض، ١٥ سطر ما يزيدوش عن ارتفاع الإطار.
    const ceiling = element.clientHeight / QCF_LINES_PER_PAGE / 1.72
    setSize((current) => Math.max(8, Math.min(46, Math.min(current * ratio * 0.999, ceiling))))
  }, [])

  // تبرير السطور: مقاس الخط بيفضل مربوط بشبكة السطور، والعرض الزيادة بيتوزع
  // على فراغات السطر (gap) لحد ما السطر يوصل عرضه في الطبعة. مبنغيرش تقسيم
  // السطور ولا بنكبّر الخط عشان نوصل للعرض.
  const fitLines = useCallback(() => {
    const frameEl = frame.current
    const pageEl = box.current
    if (!frameEl || !pageEl) return
    const targets = (lineWidths as Record<string, number[]>)[String(page)]
    const lines = Array.from(frameEl.querySelectorAll<HTMLElement>('.qcf-line'))
    // القياس المطبوع لازم يطابق عدد سطورنا بالظبط، وإلا منعرفش سطر بسطر
    if (!targets || targets.length !== lines.length) return
    const pageW = pageEl.clientWidth
    if (pageW <= 0) return
    lines.forEach((line, i) => {
      const words = Array.from(line.querySelectorAll<HTMLElement>('.qcf-w'))
      if (words.length < 2) {
        line.style.gap = ''
        return
      }
      let minLeft = Infinity
      let maxRight = -Infinity
      for (const word of words) {
        const rect = word.getBoundingClientRect()
        if (rect.left < minLeft) minLeft = rect.left
        if (rect.right > maxRight) maxRight = rect.right
      }
      const width = maxRight - minLeft
      // السطر ما يعديش عرض الإطار: لو عدّاه بيكبّر حدود الحبر كلها ويزحزح
      // كل السطور في القياس.
      const inner = frameEl.clientWidth - 4
      const target = Math.min((targets[i] ?? 0) * pageW, inner)
      const extra = target - width
      // ما نمدّش سطر أوسع من المطبوع، وما نضغطش سطر أضيق منه
      if (extra <= 0.5) {
        line.style.gap = ''
        return
      }
      const gap = extra / (words.length - 1)
      const size = parseFloat(getComputedStyle(line).fontSize) || 20
      // سقف واسع: لو السطر كلمتين بس محتاج فراغ كبير عشان يوصل لعرض الطبعة،
      // الفراغ الكبير أهون من سطر أضيق ٣٪ من المطبوعة.
      line.style.gap = `${Math.min(gap, size * 1.2).toFixed(2)}px`
    })
  }, [page])

  // شريط رأس السورة: المطبوعة شريط عريض قصير — ٠٫٨٣٧ من عرض الصفحة،
  // وارتفاعه ٠٫١١٩ من كتلة النص (مقاسين على light/p1.png و p2.png من
  // الطبعة المثبَّتة). الرسمة نفسها نسبتها ٣٫٤٥:١ مش ١٠٫٤:١، فتكبير الخط
  // لوحده بيدي شريط طويل زيادة، وبنحل الفرق بتحجيم رأسي.
  const fitHeader = useCallback(() => {
    const frameEl = frame.current
    const pageEl = box.current
    if (!frameEl || !pageEl) return
    const band = frameEl.querySelector<HTMLElement>('.qcf-band')
    const header = band?.querySelector<HTMLElement>('.qcf-surah_header')
    const pageW = pageEl.clientWidth
    const frameH = frameEl.clientHeight
    if (pageW <= 0 || frameH <= 0) return
    const lines = frameEl.querySelectorAll<HTMLElement>('.qcf-line')
    const lineSlot = lines.length > 0 && lines.length < QCF_LINES_PER_PAGE
      ? SHORT_PAGE_PITCH * pageEl.clientHeight
      : frameH / QCF_LINES_PER_PAGE
    if (lines.length < QCF_LINES_PER_PAGE) {
      // صفحة قصيرة زي المطبوعة بالظبط: نفس شبكة السطور (السطر ~٤٫٩٪ من
      // ارتفاع الصفحة) والكتلة في نص الإطار. صفحة ٢ في الطبعة حبرها من
      // ٢٩٫٦٪ لـ٧٢٫٥٪ = كتلة ٨ سطور متوسّطة، مش كتلة ملزوقة في الأول.
      frameEl.style.justifyContent = 'center'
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
    if (!band || !header) return
    // شريط رأس السورة في الطبعة: ٠٫٩١٥ من عرض الصفحة و٠٫٠٥٧ من ارتفاعها
    // (٩٨٨×١٢٣px في صفحة ١٠٨٠×٢١٦٠، مقاسين على p1 و p2 و p604). ارتفاعه
    // أكبر من شبكة السطر (٠٫٠٤٩)، وده اللي بيفصله عن السطر اللي بعده.
    const pageH = box.current?.clientHeight ?? 0
    // ارتفاع الشريط في الطبعة ٠٫٠٥٧ من الصفحة، لكن شبكة السطر عندنا ٠٫٠٤٩ —
    // شريط أطول من شبكته لازم يلمس السطر اللي بعده، فبنسيبه ٠٫٩٥ من الشبكة
    // ونسيب فراغ فوق وتحت.
    band.style.width = `${(0.915 * pageW).toFixed(1)}px`
    const bandBoxH = 0.95 * lineSlot
    band.style.height = `${bandBoxH.toFixed(1)}px`
    // سطر الشريط بياخد ارتفاع الشريط نفسه: الشريط أطول من شبكة السطر، ولو
    // سطر الشريط فضل بارتفاع الشبكة كان الشريط بيركب على السطر اللي بعده.
    const bandLine = band.parentElement
    if (bandLine) bandLine.style.height = `${bandBoxH.toFixed(1)}px`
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
    let minY = 1e9
    let maxY = -1
    for (let y = 0; y < canvas.height; y += 1) {
      for (let x = 0; x < canvas.width; x += 1) {
        if (px[(y * canvas.width + x) * 4 + 3] > 40) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    if (maxX < 0 || maxY < 0) return
    const inkW = maxX - minX + 1
    const inkH = maxY - minY + 1
    // الاسم جوه الشريط: بنظبط ارتفاع حبره على ٠٫٨ من ارتفاع الشريط، لأن
    // زخرفة QBSML نسبة عرضها لارتفاعها ٣٫٤٥:١ — لو ظبطنا العرض بتطلع أطول
    // من الشريط وتلمس السطر اللي بعده. العرض بيتبع الارتفاع.
    const bandH = 0.95 * lineSlot
    const bandW = 0.915 * pageW
    const byHeight = (100 * 0.8 * bandH) / inkH
    const byWidth = (100 * 0.86 * bandW) / inkW
    header.style.fontSize = `${Math.min(byHeight, byWidth).toFixed(2)}px`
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
      layout()
      fitWidth()
      fitHeader()
      fitLines()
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
  }, [ready, page, layout, fitWidth, fitHeader, fitLines])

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
                  overflow: 'hidden',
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
