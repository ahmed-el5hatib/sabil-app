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

/**
 * صفحة الطبعة ١٤٠٠×٢٠١٧. الصندوق لازم يبقى بنفس النسبة، والهوامش تتحسب منه
 * هو مش من المساحة المتاحة (على الديسكتوب المساحة أطول وأعرض من الصفحة).
 * الأرقام مقاسة على صفحات كاملة من الطبعة المثبَّتة (٣، ٤، ٥، ١٠٠، ٣٠٠):
 * الحبر من ١٣٫١٪ لـ٨٦٫٧٪ رأسيًا ومن ٤٫٥٪ لـ٩٦٪ أفقيًا، وثابتة على الخمسة.
 * صفحة ١ مش مرجع هامش: دي صفحة فاتحة مزخرفة ومحتواها قصير، فنسبة أول حبر
 * فيها (٣٠٫٦٪) هي مكان محتواها في نص الصفحة مش هامش الطبعة.
 */
const PAGE_RATIO = 1080 / 2160
/**
 * تباعد السطور في الطبعة مش واحد على كل الصفحات: الصفحة الكاملة بتضغط ١٥
 * سطر في ٧٣٫٦٪ من ارتفاع الصفحة (٠٫٠٤٩١ للسطر)، لكن الصفحة القصيرة زي ١ و٢
 * بتسيب تباعدها الطبيعي ٠٫٠٥٢٥ — مقاس على p1 و p2. لو استخدمنا تباعد
 * الصفحة الكاملة على صفحة قصيرة الخط بيطلع أصغر من الطبعة بـ٧٪.
 */
const SHORT_PAGE_PITCH = 0.0525
const LINE_HEIGHT_RATIO = 1.18
// السقف ٤٦px كان بيحدّ المقاس على كل صفحة كاملة (٩٩px شبكة ÷ ١٫٤١ = ٧٠)،
// فالحرف كان واقف عند ٤٦px والطبعة عايزة ~٧٠. السقف بقى واسع، والحد
// الحقيقي هو عرض السطر وارتفاع الإطار.
const MAX_SIZE = 140
const MARGIN_TOP = 0.131
const MARGIN_BOTTOM = 0.133
const MARGIN_SIDE = 0.045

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
    // نسبة ارتفاع السطر لحجم الخط في خطوط QCF4. كانت ١٫٧٢ (تقدير)، والقياس
    // على ٦٠٤ صفحة مقابل الطبعة طلّع الحرف عندنا ٠٫٨٢ من الطبعة بالظبط،
    // و٠٫٨٢ × ١٫٧٢ = ١٫٤١ — يعني النسبة الحقيقية ١٫٤١ مش ١٫٧٢، والتقدير
    // الكبير كان بيصغّر الخط ١٨٪ على كل صفحة.
    if (Math.abs(frameH - lastFrameH.current) < 0.5) return
    lastFrameH.current = frameH
    corrections.current = 0
    const count = frameEl?.querySelectorAll('.qcf-line').length ?? 0
    const slot = count > 0 && count < QCF_LINES_PER_PAGE
      ? SHORT_PAGE_PITCH * pageH
      : frameH / QCF_LINES_PER_PAGE
    const target = Math.max(8, Math.min(MAX_SIZE, slot / LINE_HEIGHT_RATIO))
    setSize(target)
  }, [])

  useEffect(() => {
    const host = box.current?.parentElement
    if (!host) return
    // من غير تصفير عدّاد التصحيحات: تصفيره هنا كان بيخلي كل تغيير في مقاس
    // الإطار يفتح دورة تصحيح جديدة، فالصفحة تفضل تعيد الضبط بدل ما تستقر.
    const fit = (): void => {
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
    // الصفحة الكاملة بس هي اللي المطبوعة بتملا عرضها: الطبعة بخط واحد لكل
    // الصفحات، فصفحة الفاتحة سطورها أقصر بطبيعتها. تمديدها على الإطار بيكبّر
    // خطها عن خط الطبعة، وده اللي كان بيطلّع طرف السطر غلط بـ١٣٪.
    if (element.querySelectorAll('.qcf-line').length < QCF_LINES_PER_PAGE) return
    // لازم نفس وحدة القياس: مستطيلات الكلمات بعد التحويل (transform)، و
    // clientWidth قبل التحويل. قبل كده كان التبرير بيستهدف عرض أصغر من
    // الحقيقي فالسطور بتطلع أضيق من الطبعة بحوالي ١٠٪.
    const frameRect = element.getBoundingClientRect()
    const unitScale = element.offsetWidth > 0 ? frameRect.width / element.offsetWidth : 1
    const inner = (element.clientWidth - 20) * unitScale
    if (inner <= 0) return
    // سطور النص بس: سطر الشريط عرضه من fitHeader (108% من الإطار)، وسطر
    // البسملة عنصره flex:1 1 auto فبياخد عرض السطر كله مهما كان مقاسه.
    // الاتنين بيفسدوا قياس أوسع سطر لو دخلوا فيه.
    const textLines = (): HTMLElement[] =>
      Array.from(element.querySelectorAll<HTMLElement>('.qcf-line')).filter(
        (line) => !line.querySelector('.qcf-band') && line.children.length >= 2
      )
    const measureWidest = (lines: HTMLElement[]): number => {
      let widest = 0
      for (const line of lines) {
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
      return widest
    }
    // حلقة محدودة (٤ لفات): نصفّر المسافات، نقيس أوسع سطر، نعدّل المقاس على
    // الصفحة نفسها (تغيير فوري بيعمل reflow فنقدر نقيس تاني)، ونعيد. قبل
    // كده كانت خطوة واحدة بس لكل تغيير إطار، فالسطور كانت تقف 13% جوّه
    // الإطار على صفحات رؤوس السور وما فيش تصحيح تاني.
    const pageEl = element.parentElement
    const pageScale = pageEl && size > 0 ? parseFloat(getComputedStyle(pageEl).fontSize) / size : 1
    let applied = size
    for (let pass = 0; pass < 4; pass += 1) {
      const lines = textLines()
      if (!lines.length) return
      for (const line of lines) line.style.columnGap = '0px'
      const widest = measureWidest(lines)
      if (!widest) return
      const ratio = inner / widest
      if (ratio > 0.99 && ratio < 1.01) break
      const ceiling = element.clientHeight / QCF_LINES_PER_PAGE / LINE_HEIGHT_RATIO
      const next = Math.max(8, Math.min(MAX_SIZE, Math.min(applied * ratio, ceiling)))
      if (Math.abs(next - applied) < 0.05) break
      applied = next
      if (pageEl) pageEl.style.fontSize = `${(applied * (pageScale || 1)).toFixed(2)}px`
    }
    if (Math.abs(applied - size) > 0.05) setSize(applied)
    // بعد ما المقاس يستقر: توزيع الفرق المتبقي على الكلمات (التبرير).
    for (const line of textLines()) {
      const words = Array.from(line.children) as HTMLElement[]
      let l0 = Infinity
      let r0 = -Infinity
      for (const word of words) {
        const rect = word.getBoundingClientRect()
        if (rect.left < l0) l0 = rect.left
        if (rect.right > r0) r0 = rect.right
      }
      const natural = r0 - l0
      if (natural <= 0) continue
      const gap = Math.max(0, (inner - natural) / (words.length - 1))
      line.style.columnGap = `${gap.toFixed(2)}px`
    }
  }, [])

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
    // البسملة: الطبعة عرضها ٠٫٤٤٢ من عرض الصفحة. من قياس الرندر: ٧٨٫٣px على
    // صفحة ١٠٨٠ بتطلع ٠٫٤٤٢ → البسملة = ٧٫٧٦٪ من عرض الصفحة (نسبة مش رقم
    // مطلق، عشان تفضل صح على أي مقاس شاشة).
    const basmalaLine = frameEl.querySelector<HTMLElement>('.qcf-bismillah')?.closest<HTMLElement>('.qcf-line')
    const pageWLayout = box.current?.clientWidth ?? 0
    if (basmalaLine && pageWLayout > 0) {
      const next = Math.max(8, Math.min(300, 0.0776 * pageWLayout))
      basmalaLine.style.fontSize = `${next.toFixed(2)}px`
    }
    if (!band || !header) return
    // شريط رأس السورة في الطبعة: ٠٫٩١٥ من عرض الصفحة و٠٫٠٥٧ من ارتفاعها
    // (٩٨٨×١٢٣px في صفحة ١٠٨٠×٢١٦٠، مقاسين على p1 و p2 و p604). ارتفاعه
    // أكبر من شبكة السطر (٠٫٠٤٩)، وده اللي بيفصله عن السطر اللي بعده.
    const pageH = box.current?.clientHeight ?? 0
    // ارتفاع الشريط في الطبعة ٠٫٠٥٧ من الصفحة، لكن شبكة السطر عندنا ٠٫٠٤٩ —
    // شريط أطول من شبكته لازم يلمس السطر اللي بعده، فبنسيبه ٠٫٩٥ من الشبكة
    // ونسيب فراغ فوق وتحت.
    // شريط الطبعة مقاس بالبكسل على p2.png: عرضه الكلي ٨٩٫٦٪ من عرض الصفحة،
    // وارتفاعه ٤٫٠٪ من ارتفاعها، وحده الوردي ٤px في صفحة ١٠٨٠.
    // العرض كنسبة من الإطار (٩١٫٣٪ من الصفحة): ٠٫٨٩٦ / ٠٫٩١٣ = ٩٨٫١٪
    band.style.width = '108%'
    const pageHBox = box.current?.clientHeight ?? 0
    const bandBoxH = Math.min(pageHBox > 0 ? 0.04 * pageHBox : lineSlot, lineSlot)
    band.style.height = `${bandBoxH.toFixed(1)}px`
    // عرض الحد بالنسب مش مدعوم في CSS، فلازم يتحسب px من عرض الصفحة
    // (٤px في صفحة ١٠٨٠ = ٠٫٣٧٪).
    // الـ shorthand بـ«0.37%» غير صالح، فالحافة مكانت بترسم خالص؛ بنحدد
    // النوع واللون صريح.
    band.style.borderStyle = 'solid'
    band.style.borderColor = '#FF0080'
    band.style.borderWidth = `${Math.max(1, (0.0037 * pageW)).toFixed(1)}px`
    // سطر الشريط بياخد ارتفاع الشريط نفسه: الشريط أطول من شبكة السطر، ولو
    // سطر الشريط فضل بارتفاع الشبكة كان الشريط بيركب على السطر اللي بعده.
    // سطر الشريط ياخد ارتفاع الشبكة العادي (٦٫٧٪ من الصفحة) والشريط جواه
    // ٤٪، عشان يفضل فراغ بين الشريط والسطر اللي تحته. قبل كده كان السطر
    // بارتفاع الشريط بالظبط فالشريطين بيلزقوا في شريط واحد.
    const bandLine = band.parentElement
    if (bandLine) {
      const slotH = frameH / QCF_LINES_PER_PAGE
      // الشريط بقى absolute فطوله ما بيأثرش على مكانه، وارتفاع سطره هو اللي
      // بيحدد مكان السطور تحته. الطبعة بتسيب بين الشريط وأول سطر نص فراغ
      // أكبر من اللي عندنا (p50: الطبعة 0.05 من الصفحة، إحنا 0.034)، فالسطر
      // الأول كان بيطلع عالي 0.02-0.03. بنزوّد ارتفاع السطر ده بالفرق.
      // الفراغ ده لصفحة فيها شريط واحد. صفحات السور المتعددة (587، 589-604)
      // ليها شبكة تانية، والتجربة ورّت إن الفراغ فيها بيزح الشرائط التانية
      // لتحت، فبنسيبه زي ما هو عليها لحد ما نشتغل عليها لوحدها.
      const bandCount = frameEl.querySelectorAll('.qcf-band').length || 1
      const bandGap = bandCount === 1 ? 0.016 * (box.current?.clientHeight ?? 0) : 0
      // صفحات السور المتعددة (587، 589-604): الطبعة بتحط كل سطر في شبكة
      // موحّدة، وإحنا بنوزّع السطور بارتفاعها الطبيعي بـ space-between،
      // فتباعدنا بيزيد تدريجيًا (زحف 0.05 على نص الصفحة) وبيلزق شريطين في
      // واحد. هنا بس بنثبّت كل سطر على ارتفاع الشبكة.
      if (bandCount > 1) {
        frameEl.style.justifyContent = 'flex-start'
        for (const line of lines) {
          line.style.height = `${slotH.toFixed(1)}px`
          line.style.alignItems = 'center'
        }
      }
      bandLine.style.height = `${(Math.max(bandBoxH, slotH) + bandGap).toFixed(1)}px`
      bandLine.style.alignItems = 'center'
      // الشريط بياخد مكانه من حد كتلة النص مش من توسيط السطر: الطبعة بتحط
      // الشريط عند 0.131 من الصفحة (نفس هامش الكتلة)، وإحنا كنا بنحطه عند
      // 0.139 لأن الإطار ليه padding 6px والسطر بيتوسّط الشريط جواه. الشريط
      // بقى absolute جوه سطره، فارتفاع السطر (اللي بيحدد مكان السطور تحته)
      // ما بيتغيّرش لما نحرّك الشريط.
      const padTop = parseFloat(getComputedStyle(frameEl).paddingTop) || 0
      bandLine.style.position = 'relative'
      band.style.position = 'absolute'
      band.style.left = '50%'
      band.style.transform = 'translateX(-50%)'
      band.style.top = `${(-padTop).toFixed(1)}px`
    }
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
    const bandH = bandBoxH
    const bandW = 0.915 * pageW
    // الاسم جوه الشريط: حبره ٠٫٦٢ من ارتفاع الشريط، فبيفضل بينه وبين الحد
    // فراغ زي الطبعة بدل ما يلمس الحد أو السطر اللي تحته.
    // مقاس اسم السورة من الطبعة: ارتفاع حبره ٢٫٧٨٪ من الصفحة والشريط ٣٫٧٢٪
    // (٠٫٧٥ من الشريط)، وعرضه ١٩٫٨٪ من الصفحة والشريط ٨٩٫٨٪ (٠٫٢٢ من الشريط).
    const byHeight = (100 * 0.90 * bandH) / inkH
    const byWidth = (100 * 0.22 * bandW) / inkW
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
      // عدّاد تشخيصي بيقرأه سكربت الإثبات عشان نعرف إذا الضبط بيلف.
      const w = window as unknown as { __qcfRuns?: number }
      w.__qcfRuns = (w.__qcfRuns ?? 0) + 1
      layout()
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
    // تحميل خط الصفحة نفسه قبل آخر ضبط: fonts.ready بترجع لما أي خط يخلص،
    // وخط الصفحة بيتحمّل متأخر، فالضبط كان بيحصل على خط بديل وبعدين يتغيّر
    // تاني بعد ~٢ ثانية. الطلب الصريح للخط بيخلي الضبط الأخير على الخط الصح.
    const firstLine = frameEl?.querySelector<HTMLElement>('.qcf-line')
    const fam = firstLine ? getComputedStyle(firstLine).fontFamily : ''
    const loadFont = fam
      ? document.fonts.load(`20px ${fam}`).catch(() => undefined)
      : Promise.resolve(undefined)
    void loadFont.then(() => {
      if (cancelled) return
      corrections.current = 0
      run()
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
      observer?.disconnect()
    }
  }, [ready, page, layout, fitWidth, fitHeader])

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
                  width: '89.6%',
                  height: '4%',
                  // flex بيفضل يقلّص العرض لسطر الشريط؛ لازم ياخد عرضه بالظبط
                  flex: '0 0 auto',
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  background: '#D8E9D8',
                  border: '0.37% solid #FF0080',
                  boxShadow: '0 0 0 1.5px #2CA4AB',
                  borderRadius: '6px',
                  color: '#111'
                }}
              >
                {['left', 'right'].map((side) => (
                  <svg
                    key={side}
                    viewBox="0 0 100 100"
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      top: '50%',
                      [side]: '0.8%',
                      transform: 'translateY(-50%)',
                      height: '92%',
                      width: 'auto',
                      aspectRatio: '1',
                      color: '#CC9E00'
                    }}
                  >
                    <circle cx="50" cy="50" r="30" fill="none" stroke="currentColor" strokeWidth="4" opacity="0.55" />
                    <circle cx="50" cy="50" r="12" fill="none" stroke="currentColor" strokeWidth="3.5" opacity="0.55" />
                    {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                      <circle
                        key={deg}
                        cx={50 + 20 * Math.cos((deg * Math.PI) / 180)}
                        cy={50 + 20 * Math.sin((deg * Math.PI) / 180)}
                        r="6.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        opacity="0.5"
                      />
                    ))}
                  </svg>
                ))}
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
