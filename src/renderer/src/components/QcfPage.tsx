import { useCallback, useEffect, useRef, useState } from 'react'
import type { QcfPage as QcfPageData, QcfWord } from '../../../shared/qcf4'
import { QCF_LINES_PER_PAGE, parseQcfVerseKey } from '../../../shared/qcf4'
import {
  ADVANCE_MEDIAN,
  ADVANCE_REF_FONT_PX,
  ADVANCE_REF_PAGE_W,
  loadQcfPage,
  qcfAdvance,
  qcfBlock,
  qcfFrame,
  qcfInkFix,
  qcfLines
} from '../lib/qcf4-pages'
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
/** عرض نطاق تقييد معامل الصفحة حوالين الوسيط (٠٫٠٢ = ±٢٪). */
const ADVANCE_CLAMP = 0.02
// امتداد نهاية السطر (الشمال) من قياس الطبعة: وسيط الفرق على ٦٠٤ صفحة.
const DEFAULT_LEFT_EXTEND = 0.0093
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
// حدود كتلة الطبعة من lines.json على ٦٠٤ صفحة: يسار ٠٫٠٤٨، يمين ٠٫٩٦١،
// فوق ٠٫١٢٤، تحت ٠٫٩٠٨ (الوسيط؛ p95 للأسفل ٠٫٩٠٧٧). الإطار كان ٠٫٠٤٥–٠٫٩٥٥
// و٠٫١٣١–٠٫٨٦٧، أي أضيق من كتلة الطبعة نفسها، فكان بيضغط النص لجوّه بدل ما
// يحدّ الكتلة. الحدود دي هي اللي الإطار بيرسمها، والحرف بيتقيس عليها.
const MARGIN_TOP = 0.124
const MARGIN_BOTTOM = 0.092
const MARGIN_LEFT = 0.048
const MARGIN_RIGHT = 0.039
/** عرض حدود الإطار بالبكسل (نفس قيمة CSS) — بيتخصم عشان الحبر يبدأ عند الحد. */
const FRAME_BORDER = 1.5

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
  // مقاس الضبط النهائي مخزّن مع مفتاح التخطيط. المقاس لازم يبقى مستقل عن
  // هندسة السطر (موضعه وعرضه): لو الهندسة دخلت في حساب المقاس، قصّ عرض السطر
  // بيخلّي الكلمات تنكمش فالقياس يطلع أصغر فاللفّة تكبّر الخط للتعويض،
  // فالصفحة كلها تتغيّر — وده اللي طلّع كل صفحة أضيق ٦٫٣٪ في كل محاولة.
  const fitScale = useRef<{ key: string; scale: number } | null>(null)
  // بيتزوّد كل ما خط الصفحة يخلص تحميل: الضبط اللي اتعمل على خط بديل ما ينفعش
  // يتخزّن كأنه نهائي.
  const fontGen = useRef(0)
  const [data, setData] = useState<QcfPageData | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [size, setSize] = useState(26)
  // لو الإطار اتغيّر أثناء الضبط (سكرول بار ظهر أو اختفى، أو المساحة لسه بتتحرك)
  // بنعيد الضبط مرة كمان بدل ما الهندسة تفضل على المقاس القديم.
  const [nudge, setNudge] = useState(0)
  const nudgeTries = useRef(0)
  // المساحة (بما فيها حشوة شرائط التحكم) بتتغيّر لما المستخدم يخفي الأدوات أو
  // يكبّر. المقاس لوحده مش كفاية: الهندسة (موضع وعرض كل سطر) لازم تتحسب تاني
  // على عرض الورقة الجديد، وإلا النص يفضل بعرض الورقة القديمة ويطلع بره الإطار
  // (اتقفش على الجهاز ٢٦ ديسمبر: ٤٧px شمال بعد إخفاء الأدوات).

  // المقاس المخزّن بتاع صفحة تانية ما ينفعش يتحسب لهذه الصفحة.
  useEffect(() => {
    fitScale.current = null
  }, [page])

  // الخطوط مش جوه الحزمة: بنتأكد من خط الصفحة (وخط رأس السورة لو موجود)
  // قبل الرسم. لو ناقص بيتحمّل من الشبكة مرة واحدة وبيتخزن على الجهاز.
  useEffect(() => {
    let live = true
    setData(null)
    setReady(false)
    setFailed(false)
    // خط الصفحة بينزل من الشبكة أول مرة بس. لو النت مقطوع أو التنزيل اتعلّق،
    // لازم الصفحة تقول كده بدل ما تفضل «بيتفتح…» للأبد.
    const timer = window.setTimeout(() => {
      if (live) setFailed(true)
    }, 15000)
    void loadQcfPage(page)
      .then(async (p) => {
        if (!live) return
        if (!p) {
          setFailed(true)
          return
        }
        setData(p)
        const families = new Set<string>([p.font])
        for (const line of p.lines) {
          for (const word of line.words) if (word.font) families.add(word.font)
        }
        const results = await Promise.all([...families].map((f) => ensureFont(f)))
        if (!live) return
        if (results.every(Boolean)) {
          window.clearTimeout(timer)
          setReady(true)
        } else {
          setFailed(true)
        }
      })
      .catch(() => {
        if (live) setFailed(true)
      })
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [page, attempt])

  // الصفحة بنسبة الطبعة جوه المساحة المتاحة، والهوامش من الصندوق ده، والمقاس
  // من ارتفاع الإطار بعد الهوامش. الترتيب هو الإصلاح: قبل كده الهوامش كانت
  // بتتحط على صندوق ارتفاعه = المساحة المتاحة كلها، والمقاس كان بيتحسب قبلها،
  // فـ١٥ سطر كانوا بيطفحوا الإطار على الديسكتوب.
  const layout = useCallback(() => {
    const boxEl = box.current
    const host = boxEl?.parentElement
    if (!boxEl || !host) return
    // المساحة المتاحة هي صندوق المحتوى، مش clientHeight: في قارئ ملء الشاشة
    // المساحة بتحجز ٩٢ فوق و١٠٤ تحت لشرائط التحكم، وclientHeight بيحسبهم
    // ضمن الارتفاع، فالصفحة كانت بتطلع أطول من المساحة الحقيقية بحوالى ١٩٦px
    // وحدّ الإطار السفلى يستخبى تحت الشريط (٢٦ ديسمبر).
    const hostCs = getComputedStyle(host)
    const hostW =
      host.clientWidth -
      (parseFloat(hostCs.paddingLeft) || 0) -
      (parseFloat(hostCs.paddingRight) || 0)
    const hostH =
      host.clientHeight -
      (parseFloat(hostCs.paddingTop) || 0) -
      (parseFloat(hostCs.paddingBottom) || 0)
    if (hostW < 40 || hostH < 80) return
    // التكبير بيكبّر الورقة نفسها (والإطار معاها) مش الحروف جوه إطار ثابت:
    // قبل كده كان fontSize = size × fontScale، فالحروف بتكبر والإطار واقف،
    // وعلى ١٤٠٪ النص كان بيطلع بره الإطار (٢٦ ديسمبر). دلوقتي الورقة بتكبر
    // والمساحة بتسكرول، فالنص يفضل جوه إطاره على أي نسبة.
    const zoom = Math.max(0.5, Math.min(2.5, fontScale || 1))
    // العرض المكبَّر بيتحدّد بالمساحة: قبل كده كان pageW = min(hostW, hostH×النسبة)×zoom
    // وmax-width:100% بيقصّ العرض لِhostW والارتفاع بيفضل محسوب على العرض اللي
    // اتقصّ، فالورقة بتفقد نسبة الطبعة (على ١٤٠٪ والأدوات مخفية: ٣٨٤×١٠٥٦ بدل
    // ٣٨٤×٧٦٨). ساعتها الإطار — وهو محسوب بنسبة من الورقة — بيضيق بالنسبة للعرض،
    // والحبر (نسب الطبعة من عرض الورقة) بيطلع بره الإطار ٢٥px يمين و١١px شمال
    // (اتقفش على الجهاز ٢٦ ديسمبر). فبنقصّ العرض قبل ما نحسب الارتفاع.
    const pageW = Math.min(hostW, Math.min(hostW, hostH * PAGE_RATIO) * zoom)
    const pageH = pageW / PAGE_RATIO
    boxEl.style.flex = '0 0 auto'
    // لو العرض هو اللي حدّد المقاس، الإطار بيبقى أقصر من المساحة: نوسّطه
    boxEl.style.margin = 'auto'
    boxEl.style.width = `${pageW.toFixed(1)}px`
    boxEl.style.height = `${pageH.toFixed(1)}px`
    // كتلة النص لصفحات رؤوس السور من قياس الطبعة نفسها (frames.json):
    // الطبعة بتوسّع الكتلة على صفحات السور المتعددة لحد 0.0565-0.9648 من
    // الصفحة (p604)، وإحنا كنا بنستخدم 0.131-0.867 على كل الصفحات، فسطورنا
    // كانت بتتكدس في نص الصفحة وما تقابلش سطور الطبعة.
    // قياس الطبعة بيتستخدم لصفحات السور المتعددة بس: دي اللي الطبعة بتوسّع
    // فيها الكتلة (p604 من 0.0565 لـ0.9648 بدل 0.131-0.867). الصفحات العادية
    // وشريط واحد فضلت على الهوامش اللي بتعدّي عليها البوابة، لأن قياس الطبعة
    // عليها قرّب الكتلة من حد الصفحة وخرّب صفحات كانت سليمة (1، 440، 586، 592).
    const frameBox = (data?.lines.filter(
      (l) => l.words.length === 1 && l.words[0].type === 'surah_header'
    ).length ?? 0) > 1 ? qcfFrame(page) : null
    const hasBand = (data?.lines.filter(
      (l) => l.words.length === 1 && l.words[0].type === 'surah_header'
    ).length ?? 0) > 0
    // صفحات السور كانت مستثناة من كتلة الطبعة المقيسة، فإطارها كان بيفضل على
    // هوامش ثابتة (١٣٫١ / ١٣٫٣) بينما حبر الطبعة على الصفحات دي بيمتد من ٩٫٤
    // لـ٩٠٫١ من ارتفاع الصفحة — يعني الإطار كان مرسوم جوّه صندوق حبر الطبعة،
    // وآخر سطر بيعدّي حدّه السفلي (٨٦ صفحة من ٩٨ صفحة سورة، مسح ٦٠٤ صفحة
    // ٢٦ ديسمبر). فبناخد الكتلة المقيسة لكل صفحة كاملة، بسورتها كمان.
    const blk = (data?.lines.length ?? 0) >= QCF_LINES_PER_PAGE ? qcfBlock(page) : null
    const inkInset = 0.0035
    // الإطار لازم يبقى بره حبر الطبعة شوية، زي ما الطبعة بترسم حد بره حبرها: لو
    // وقف على صندوق الحبر بالظبط، آخر سطر يبقى ملامس للحد الذهبي — تقنيًا جوّه،
    // وبالعين مش جوّه. ١٫٢٪ من ارتفاع الصفحة (≈٧px عند ٥٥٨) بتنزّل الحد تحت
    // آخر سطر بمسافة باينة. بتتطبق على صفحات السور بس، عشان الصفحات اللي كانت
    // سليمة ما تتحركش ولا بكسل.
    // الهامش السفلي = المسافة من آخر حبر لآخر الصفحة، فزيادة الإطار معناها
    // تقليل الهامش (طرح bandAir)، مش زيادته. أول محاولة (٢٦ ديسمبر) زوّدته
    // فالإطار فضل ضيق و٧٣ صفحة سورة لسه بتعدّي الحد.
    const bandAir = hasBand ? 0.012 : 0
    // صفحة فيها شريط سورة: الشريط بيترسم فوق كتلة النص المقيسة (blk[0] هو أول
    // حبر النص، مش أول حبر الصفحة)، فالإطار لازم يطلع فوقه بقيمة الشريط نفسه
    // (٠٫٠٥٥٢ × bh) مش بـ bandAir ١٫٢٪. الاتنين كانوا بيسيبوا ٣٥ صفحة سورة
    // حبرها فوق الحد الأعلى للصفحة (٤٤٦: ٨٫٤px، ٣٧٧: ٨٫٧px).
    const bandFracTop = hasBand ? 0.0552 * (qcfInkFix(page)?.bh ?? 1) : 0
    const padTopFrac = blk
      ? Math.max(0.02, blk[0] - (hasBand ? bandFracTop + 0.004 : inkInset))
      : frameBox ? Math.max(0.02, frameBox[0] - bandAir) : MARGIN_TOP
    const padBottomFrac = blk
      ? Math.max(0.02, 1 - blk[1] - (hasBand ? bandAir : inkInset))
      : frameBox ? Math.max(0.02, 1 - frameBox[1] - bandAir) : MARGIN_BOTTOM
    // هامش الصفحة من frames.json، مع تصحيح لكل صفحة: pdt/pdb بيقلّلو الهامش
    // (يعني بيكبّروا الإطار) لما كتلة حبر الطبعة أطول من كتلتنا — التباعد في
    // الصفحة الكاملة جاي من ارتفاع الإطار، مش من مقاس الحرف (ص٥٧٢: كتلتنا
    // ٠٫٧٣٧ من الصفحة والطبعة ٠٫٧٧٨، −٤٫٨٪).
    // الصفحات القصيرة ليها مسار تاني للهامش (pdt/pdb على الإطار)، فالمفتاح
    // هنا للصفحة الكاملة بس عشان ما يتضاعفش.
    const inkFixPad = (data?.lines?.length ?? 0) >= QCF_LINES_PER_PAGE ? qcfInkFix(page) : null
    const padTopFracFix = Math.max(0.02, padTopFrac - (inkFixPad?.pdt ?? 0))
    const padBottomFracFix = Math.max(0.02, padBottomFrac - (inkFixPad?.pdb ?? 0))
    boxEl.style.paddingTop = `${(padTopFracFix * pageH - FRAME_BORDER).toFixed(1)}px`
    boxEl.style.paddingBottom = `${(padBottomFracFix * pageH - FRAME_BORDER).toFixed(1)}px`
    boxEl.style.paddingLeft = `${(MARGIN_LEFT * pageW - FRAME_BORDER).toFixed(1)}px`
    boxEl.style.paddingRight = `${(MARGIN_RIGHT * pageW - FRAME_BORDER).toFixed(1)}px`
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
    const shortBlk = count > 0 && count < QCF_LINES_PER_PAGE ? qcfBlock(page) : null
    const slot = count > 0 && count < QCF_LINES_PER_PAGE
      ? (shortBlk
          ? ((shortBlk[1] - shortBlk[0]) * pageH) / count
          : SHORT_PAGE_PITCH * pageH)
      : frameH / QCF_LINES_PER_PAGE
    const ratio = count > 0 && count < QCF_LINES_PER_PAGE
      ? LINE_HEIGHT_RATIO * 1.74
      : LINE_HEIGHT_RATIO
    const target = Math.max(8, Math.min(MAX_SIZE, slot / ratio))
    setSize(target)
    // fontScale في التبعيات: من غيرها الـclosure بيفضل شايف أول نسبة، فالتكبير
    // ما بيغيّرش مقاس الورقة خالص (اتقفش على 0.22.26).
  }, [page, data, fontScale])

  useEffect(() => {
    const onBlocks = (): void => layout()
    window.addEventListener('qcf4-blocks', onBlocks)
    return () => window.removeEventListener('qcf4-blocks', onBlocks)
  }, [layout])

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
  }, [layout, data, ready, fontScale])

  // الارتفاع مش كفاية: على شاشة ضيقة السطر بيطلع أوسع من الإطار وأول وآخر
  // كلمة بيتقصّوا. بنقيس أوسع سطر من حدود كلماته الفعلية (مش scrollWidth، لأن
  // الفايض في RTL بيتطلّع بره الصندوق من غير ما يتحسب) ونصغّر بنسبة الفرق.
  // خطوة ٢ هتحط هنا موضع كل سطر وعرضه من lines.json — بإحداثيات الإطار
  // نفسه — بعد ما المقاس يتقفل ويتخزّن. دلوقتي فاضية عن قصد: هدف خطوة ١ إن
  // المقاس يبقى مستقل عن الهندسة، مش إن السطور تتحرك.
  // مركز حبر السطر جوه صندوقه، مش مركز الصندوق: مقاييس الحبر بتختلف من سطر
  // لسطر (سطر فيه مدالية نازلة لتحت، سطر كله حروف عالية). الموضع بالمركز
  // الهندسي طلّع آخر سطور بعض الصفحات 0.02-0.029 بعيدة راسيا وأطرافها مطابقة.
  // المقاييس الرأسية من الكانفس موثوقة؛ أفقيا لأ (اتجربت وفشلت).
  const inkCenterFromTop = (words: HTMLElement[], boxH: number): number => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return boxH / 2
    let asc = 0
    let desc = 0
    let fAsc = 0
    let fDesc = 0
    let size = 0
    for (const w of words) {
      const cs = getComputedStyle(w)
      const text = (w.textContent ?? '').trim()
      if (!text) continue
      ctx.font = `${cs.fontSize} ${cs.fontFamily}`
      const m = ctx.measureText(text)
      asc = Math.max(asc, m.actualBoundingBoxAscent ?? 0)
      desc = Math.max(desc, m.actualBoundingBoxDescent ?? 0)
      if (!size) {
        fAsc = m.fontBoundingBoxAscent ?? 0
        fDesc = m.fontBoundingBoxDescent ?? 0
        size = parseFloat(cs.fontSize) || 0
      }
    }
    if (!size || (!asc && !desc)) return boxH / 2
    const baselineFromTop = (size - (fAsc + fDesc)) / 2 + fAsc
    const center = baselineFromTop + (desc - asc) / 2
    if (!isFinite(center) || center < 0 || center > boxH * 1.2) return boxH / 2
    return center
  }

  // ارتفاع حبر السطر بالبكسل من مقاييس الخط نفسه. البوابة بتقيس ارتفاع شريط
  // الحبر في الصورة، والتطبيق ما بيلهوش وصول للصورة؛ الكانفس بيدي نفس الحبر
  // (صعود + هبوط الحرف) فبنستخدمه كوحدة قياس للمقاس.
  const inkHeightPx = (words: HTMLElement[]): number => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return 0
    let asc = 0
    let desc = 0
    for (const w of words) {
      const cs = getComputedStyle(w)
      const text = (w.textContent ?? '').trim()
      if (!text) continue
      ctx.font = `${cs.fontSize} ${cs.fontFamily}`
      const m = ctx.measureText(text)
      asc = Math.max(asc, m.actualBoundingBoxAscent ?? 0)
      desc = Math.max(desc, m.actualBoundingBoxDescent ?? 0)
    }
    return asc + desc
  }

  const applyLineGeom = useCallback((_scale: number): void => {
    const frameEl = frame.current
    const pageEl = box.current
    if (!frameEl || !pageEl) return
    // الصفحة المعايرة بتيجي بهندسة مقيسة من بكسلات الرسم نفسه (inkfix.json)؛
    // غير كده بنفضل على هندسة الطبعة الخام.
    const fix = qcfInkFix(page)
    // لو فيه تصحيح نصي، السطور اللي مالهاش مفتاح (الشرائط) تاخد صفوفها من
    // الطبعة زي ما هي — مش من صفوف التصحيح المفهرسة.
    const rows = fix?.rowsByText ? qcfLines(page) : (fix?.rows ?? qcfLines(page))
    // التصحيح النصي: بنقراه بنص السطر نفسه (زي ما الأداة كتبته من DOM)، مش
    // بفهرس — عشان أي إزاحة بين فهرس العناصر وفهرس صفوف القياس ما تزحش
    // التصحيح لسطر تاني. التكرار بياخد لاحقة #n.
    const rowsByText = fix?.rowsByText
    const seenText = new Map<string, number>()
    if (!rows) return
    const lines = Array.from(frameEl.querySelectorAll<HTMLElement>('.qcf-line'))
    if (!lines.length) return
    const pr = pageEl.getBoundingClientRect()
    const fr = frameEl.getBoundingClientRect()
    const unit = pageEl.offsetWidth > 0 ? pr.width / pageEl.offsetWidth : 1
    if (!unit) return
    const offX = (fr.left - pr.left) / unit
    const offY = (fr.top - pr.top) / unit
    const pageW = pageEl.clientWidth
    const pageH = pageEl.clientHeight
    // إزاحة رأسية واحدة للصفحة كلها (نسبة من ارتفاع الصفحة). الصفحات اللي
    // تباعدها متساوي زي الطبعة بتحتاج رقم واحد بدل ١٥ صف: الكتلة بتتحرك
    // كلها، والتباعد ما بيتغيّرش. الرقم بيتحسب من فرق أول حبر بينّا وبين
    // الطبعة (أداة المعايرة بتكتبه).
    const dyPx = (fix?.dy ?? 0) * pageH
    // وإزاحة أفقية واحدة كمان: الكتلة كلها بتتزح يمين/شمال بنفس المنطق.
    const dxPx = (fix?.dx ?? 0) * pageW

    frameEl.style.position = 'relative'
    for (let i = 0; i < lines.length; i += 1) {
      const el = lines[i]
      let row = rows[i]
      if (rowsByText) {
        const t = (el.textContent ?? '').trim()
        const nSeen = seenText.get(t) ?? 0
        seenText.set(t, nSeen + 1)
        const key = nSeen === 0 ? t : `${t}#${nSeen}`
        const byText = rowsByText[key]
        if (byText) row = byText
      }
      if (!row) continue
      // شريط رأس السورة زخرفة: عرضه وارتفاعه من fitHeader، وموضعه الرأسي من
      // الطبعة زي أي سطر — من غيره الشريط بيزح صندوق الحبر كله فتطلع كل
      // السطور مزحولة بنفس المقدار.
      if (el.querySelector('.qcf-band')) {
        const hb = el.offsetHeight
        el.style.position = 'absolute'
        el.style.left = `${(0.5 * pageW + dxPx - offX - el.offsetWidth / 2).toFixed(1)}px`
        el.style.top = `${(row[0] * pageH + dyPx - offY - hb / 2).toFixed(1)}px`
        continue
      }
      const words = Array.from(el.children) as HTMLElement[]
      if (!words.length) continue
      // مقاس الحرف من قياس الطبعة: ارتفاع حبر السطر المطلوب (ih × ارتفاع
      // الصفحة) مقسوم على نسبة حبر الخط للمقاس. ده بيفصل المقاس عن العرض:
      // الحرف بياخد مقاس الطبعة، والتبرير بيظبط عرض السطر بعده.
      if (fix?.ih && words.length > 1) {
        const cur = parseFloat(getComputedStyle(el).fontSize) || 0
        const ink = inkHeightPx(words)
        if (cur > 0 && ink > 0) {
          const next = Math.max(6, Math.min(400, (fix.ih * pageH) / (ink / cur)))
          if (Math.abs(next - cur) > 0.05) el.style.fontSize = `${next.toFixed(2)}px`
        }
      }
      let l0 = Infinity
      let r0 = -Infinity
      for (const w of words) {
        const r = w.getBoundingClientRect()
        if (r.left < l0) l0 = r.left
        if (r.right > r0) r0 = r.right
      }
      const natural = (r0 - l0) / unit
      if (!isFinite(natural) || natural <= 0) continue
      // حبر الطبعة أضيق من صندوق حرفنا بنسبة ٠٫٩٢٥ (قياس على ٦٠٤ صفحة)،
      // فصندوق السطر المطلوب = حبر الطبعة ÷ ٠٫٩٢٥.
      // توسيع يمين السطر بمقدار واحد للصفحة (dw): الطرف الأيمن عندنا بيطلع
      // أقصر من الطبعة على صفحات معيّنة، والزيادة على صندوق السطر بتحرّك
      // طرفه الأيمن بنفس المقدار وبتسيب الشمال زي ما هو.
      // dw بيمدّ الطرف الأيمن بس (زي ما لو صف الطبعة اتزوّد): مركز السطر
      // بيتزح نص المقدار مع العرض، فالشمال بيفضل في مكانه.
      const dwRow = fix?.dw ?? 0
      // امتداد عام لنهاية السطر (الشمال في RTL): قياس ٦٠٤ صفحة طلّع إن طرفنا
      // الشمال أقصر من الطبعة بـ٠٫٠٠٩٣ من عرض الصفحة (وسيط)، واليمين مطابق.
      // فبنسحب بداية الحبر شمال بالمقدار ده — مفتاح عام، مش لكل صفحة.
      // الصفحات اللي ليها تصحيح مضبوط أصلًا (dx/dw) متاخدش الامتداد العام،
      // وإلا الاتنين يتجمعوا وتتزح تاني.
      const dlRow = fix ? (fix.dl ?? 0) : DEFAULT_LEFT_EXTEND
      const inkW = (row[2] + dwRow - (row[1] - dlRow)) * pageW
      // سطر النص = عرض حبر الطبعة بالظبط. كان مقسوم على ٠٫٩٢٥ (تقدير إن صندوق
      // خطنا أوسع من حبره) فكل سطر بيطلع ٦٫٧٪ أوسع من الطبعة ويمسك الإطار
      // الذهبي. البسملة (كلمة واحدة) سايبينها على القديم لحد ما تتظبط لوحدها.
      // البسملة كلمة واحدة بصندوق حبره ٠٫٩٢٥ من صندوقها، فمقاسها من
      // inkW/0.925 (زي ما كانت)؛ سطور النص من inkW مباشرة.
      // البسملة (كلمة واحدة): في الأصل بتتقسم على ٠٫٩٢٥ لأن صندوق حبر البسملة
      // أضيق من صندوقها. بس ده مش صحيح على كل الصفحات: على ٦٠٤ الطبعة بتقول
      // ٠٫٧٨٣ من عرض الصفحة وإحنا كنا ٠٫٨٤٧ (+٨٪)، بينما على ٢٩٣ و٥٢٠ و٥٨٣
      // و٥٩٦ القسمة دي هي اللي بتظبّطها. فبقت مفتاح لكل صفحة: bw = ١ يعني
      // خُد عرض حبر الطبعة زي ما هو، والافتراضي يفضل زي ما كان.
      const targetW = words.length === 1 ? inkW / (fix?.bw ?? 0.925) : inkW
      const cx = (((row[1] - dlRow) + row[2] + dwRow) / 2) * pageW
      // سطر بكلمة واحدة (البسملة في خط QBSML): المسافات مش هتوسّعه، فمقاس
      // حرفه هو اللي بيتظبط على عرض حبر الطبعة. الطبعة نفسها بتكتب البسملة
      // بمقاس أكبر، فالتكبير هنا مطابق للطبعة مش تمديد.
      if (words.length === 1) {
        const cur = parseFloat(getComputedStyle(el).fontSize) || 0
        // الكلمة الواحدة (البسملة) بتملا صندوقها بـflex، فمستطيلها بيساوي
        // الصندوق مش عرض النص — والنص بيطلع منه بره. scrollWidth هو عرض النص
        // الحقيقي، وعليه بنحسب المقاس اللي يوصله لعرض الطبعة.
        const natural1 = Math.max(natural, el.scrollWidth || 0, words[0]?.scrollWidth || 0)
        if (cur > 0 && natural1 > 0) {
          const next = Math.max(8, Math.min(400, (cur * targetW) / natural1))
          if (Math.abs(next - cur) > 0.05) el.style.fontSize = `${next.toFixed(2)}px`
        }
        el.style.position = 'absolute'
        el.style.width = `${targetW.toFixed(1)}px`
        el.style.left = `${(cx + dxPx - offX - targetW / 2).toFixed(1)}px`
        el.style.top = `${(row[0] * pageH + dyPx - offY - el.offsetHeight / 2).toFixed(1)}px`
        el.style.right = 'auto'
        el.style.justifyContent = 'center'
        el.style.transform = ''
        continue
      }
      const h = el.offsetHeight
      // مع ih/fs/fh الحرف بيكبر فالنص الطبيعي بيبقى أوسع من الطبعة: الصندوق
      // يفضل عرض الطبعة وscaleX يضغط النص، وإلا الطرف بيزيد عن الطبعة.
      const width = (fix?.ih || fix?.fs || fix?.fh) && targetW < natural ? targetW : Math.max(targetW, natural)
      el.style.position = 'absolute'
      el.style.width = `${width.toFixed(1)}px`
      el.style.left = `${(cx + dxPx - offX - width / 2).toFixed(1)}px`
      el.style.top = `${(row[0] * pageH + dyPx - offY - inkCenterFromTop(words, h)).toFixed(1)}px`
      el.style.right = 'auto'
      el.style.justifyContent = 'space-between'
      el.style.columnGap = '0px'
      const sx = targetW < natural ? targetW / natural : 1
      el.style.transformOrigin = 'center'
      el.style.transform = sx < 0.999 ? `scaleX(${sx.toFixed(4)})` : ''
    }
  }, [page])

  const fitWidth = useCallback(() => {
    const element = frame.current
    if (!element) return
    // الصفحة الكاملة بس هي اللي المطبوعة بتملا عرضها: الطبعة بخط واحد لكل
    // الصفحات، فصفحة الفاتحة سطورها أقصر بطبيعتها. تمديدها على الإطار بيكبّر
    // خطها عن خط الطبعة، وده اللي كان بيطلّع طرف السطر غلط بـ١٣٪.
    if (element.querySelectorAll('.qcf-line').length < QCF_LINES_PER_PAGE) {
      // صفحة قصيرة (الفاتحة وأول البقرة): المطبوعة سطورها أقصر بطبيعتها، فمش
      // بنمدّها على الإطار. بس لو السطر أوسع من الإطار بنصغّره لحد ما يدخل —
      // على شاشة ضيقة كتلة النص كانت بتعدّي الإطار الذهبي من الجناب.
      const pageEl = box.current
      const inner = element.clientWidth
      if (!pageEl || inner <= 0) return
      const fr = element.getBoundingClientRect()
      const unit = element.offsetWidth > 0 ? fr.width / element.offsetWidth : 1
      let widest = 0
      for (const line of Array.from(element.querySelectorAll<HTMLElement>('.qcf-line'))) {
        // الشريط والبسملة ليهم مقاساتهم الخاصة (fitHeader)، فمش بيدخلوا في
        // قياس أعرض سطر نص.
        if (line.querySelector('.qcf-band') || line.querySelector('.qcf-bismillah')) continue
        const ws = Array.from(line.children) as HTMLElement[]
        let l0 = Infinity
        let r0 = -Infinity
        for (const w of ws) {
          const r = w.getBoundingClientRect()
          if (r.left < l0) l0 = r.left
          if (r.right > r0) r0 = r.right
        }
        if (r0 > l0 && unit > 0) widest = Math.max(widest, (r0 - l0) / unit)
      }
      // هدف الصفحة القصيرة = عرض كتلة الطبعة نفسها (من صفوفها)، مش عرض الإطار:
      // الفاتحة حبرها ٠٫١٣١٥–٠٫٨٧٥٩ بينما الإطار ٠٫٠٤٧–٠٫٩٦٠. لو مدّيناها على
      // الإطار بتبقى ٨٪ أوسع من الطبعة (فحص الحبر المطلق كان بيمسكها).
      const rows = qcfInkFix(page)?.rows ?? qcfLines(page)
      const pageWNow = box.current?.clientWidth ?? 0
      let refWidest = 0
      if (rows && pageWNow > 0) {
        for (const row of rows) {
          if (!row || row.length < 3) continue
          refWidest = Math.max(refWidest, (row[2] - row[1]) * pageWNow)
        }
      }
      // سقف الإطار برضه لازم يتحترم (شاشة ضيقة).
      const limit = Math.min(inner, refWidest > 0 ? refWidest : inner * 0.92)
      if (widest > 0 && Math.abs(widest - limit) > 0.5) {
        const curCss = parseFloat(getComputedStyle(pageEl).fontSize) || size
        // مقاس الصفحة القصيرة من الطبعة + معامل مقيس لكل صفحة (fs): التباعد
        // وارتفاع الحبر في الصفحة القصيرة مشتقين من المقاس، فأي زيادة في
        // ارتفاع الحبر بتتقاس وتتصحح بمعامل واحد.
        const fs = qcfInkFix(page)?.fs ?? 1
        const nextCss = Math.max(8, Math.min(300, (curCss * (limit / widest)) * fs))
        if (Math.abs(nextCss - curCss) > 0.05) pageEl.style.fontSize = `${nextCss.toFixed(2)}px`
      }
      // ضبط تباعد الصفحة القصيرة من غير ما نلمس المقاس: زيادة حشو تحت
      // الإطار بتقلّل الفراغ اللي space-between بيوزّعه، فالتباعد يقل والكتلة
      // تفضل من فوق زي ما هي. وdy بيزح الإطار كله لو الكتلة واقعة غلط.
      const fixShort = qcfInkFix(page)
      if (fixShort?.rows) {
        // الصفحات القصيرة كانت بترجع من هنا قبل applyLineGeom، فأي `rows`
        // مكتوب لها كان بيتجاهل بالكامل (ص٦٠٤: تلات تعديلات مختلفة على صفوفها
        // وطلعت نفس النتيجة حرف بحرف). لو فيه صفوف مقيسة، بنسلّم الهندسة
        // للسطور نفسها بنفس مسار الصفحات المعايرة بدل شبكة الارتفاع الثابتة.
        applyLineGeom(0)
        return
      }
      if (fixShort) {
        const pageHNow = pageEl.clientHeight
        const pdb = fixShort.pdb ?? 0
        const pdt = fixShort.pdt ?? 0
        if (pdb || pdt) {
          element.style.paddingBottom = `${Math.max(0, pdb * pageHNow).toFixed(1)}px`
          element.style.paddingTop = `${Math.max(0, 6 + pdt * pageHNow).toFixed(1)}px`
        }
        // تباعد ثابت من الطبعة: الإطار justify-content:center، فالتباعد =
        // ارتفاع صندوق السطر، وده كان ٢× المقاس (٠٫٠٥٢٥ مقابل ٠٫٠٤٢٣ للطبعة).
        // بنحط ارتفاع كل سطر = مسافة الطبعة.
        const lhFix = fixShort.lh
        if (lhFix) {
          const S = lhFix * pageHNow
          for (const el of Array.from(element.querySelectorAll<HTMLElement>('.qcf-line'))) {
            el.style.height = `${S.toFixed(1)}px`
            el.style.minHeight = `${S.toFixed(1)}px`
            el.style.alignItems = 'center'
          }
        }
        if (fixShort.dy) {
          element.style.position = 'relative'
          element.style.top = `${(fixShort.dy * pageHNow).toFixed(1)}px`
        }
      }
      return
    }
    // صفحة معايرة: مقاس حبرها مقيس من الطبعة، وضبط العرض بيغيّره (بيصغّر
    // الحرف لحد ما السطر يوصل العرض، وده بالظبط اللي كان بيخلّي الحبر نص
    // مقاس الطبعة). فبنطبّق الهندسة المقيسة على طول.
    if (qcfInkFix(page)?.ih) {
      applyLineGeom(size)
      return
    }
    // خطوة ١: الضبط ما يقيسش هندسة السطر. بنشيل أي عرض أو موضع مضمّن على
    // السطر قبل القياس، فالمقاس يتحدد من اتحاد الكلمات الطبيعية في إحداثيات
    // الصفحة، والهندسة بعد كده ما تعملش لفّة تصحيح عكسية.
    for (const line of element.querySelectorAll<HTMLElement>('.qcf-line')) {
      line.style.width = ''
      line.style.position = ''
      line.style.top = ''
      line.style.left = ''
      line.style.right = ''
    }
    const startFrameW = element.clientWidth
    const startFrameH = element.clientHeight
    const pageElForKey = box.current
    const fitKey = [
      element.clientWidth.toFixed(2),
      element.clientHeight.toFixed(2),
      (pageElForKey?.clientWidth ?? 0).toFixed(2),
      (pageElForKey?.clientHeight ?? 0).toFixed(2),
      pageElForKey ? getComputedStyle(pageElForKey).fontSize : '',
      // معامل الصفحة جزء من المفتاح: في نسخة الموبايل الملف بيتحمّل بالـfetch،
      // فأول ضبط بيشوف null وبيكاش النتيجة؛ من غير المفتاح ده الضبط بيفضل على
      // المقاس القديم والمعايرة ما بتوصلش للشاشة (اتقفش بالجهاز ٢٧ ديسمبر:
      // QCFFIT طلع 16.39 على كل صفحة ١٣ سطر، وده سقف الإطار مش المعايرة).
      String(qcfAdvance(page) ?? 0),
      fontGen.current
    ].join('|')
    if (fitScale.current && fitScale.current.key === fitKey) {
      applyLineGeom(fitScale.current.scale)
      return
    }
    // لازم نفس وحدة القياس: مستطيلات الكلمات بعد التحويل (transform)، و
    // clientWidth قبل التحويل. قبل كده كان التبرير بيستهدف عرض أصغر من
    // الحقيقي فالسطور بتطلع أضيق من الطبعة بحوالي ١٠٪.
    const frameRect = element.getBoundingClientRect()
    const unitScale = element.offsetWidth > 0 ? frameRect.width / element.offsetWidth : 1
    // هدف التبرير = عرض كتلة الطبعة + هوامش الحروف: حبر الطبعة 0.911 من عرض
    // الصفحة، وصناديق خطوط QCF4 أوسع من حبرها بـ0.925، فالاتحاد المطلوب
    // 0.911/0.925 = 0.987 من عرض الصفحة. قبل كده كان الهدف عرض الإطار ناقص
    // 20px، فالحبر بيقف عند 0.824 والطبعة عند 0.911.
    const pageWForFit = box.current?.clientWidth ?? 0
    // المقاس بيتظبط على عرض الإطار (ناقص 20px) زي ما كان — ده اللي بيخلي
    // الحرف في مقاس الطبعة. التبرير لوحده هو اللي بيروح لعرض كتلة الطبعة.
    // هدف المقاس = هدف التبرير: الحرف يكبر لحد ما السطر الطبيعي (من غير
    // مسافات) يوصل اتحاد صناديق الطبعة (0.987 من الصفحة = حبر 0.913 بعد
    // هوامش الحروف 0.925). قبل كده كان الهدف عرض الإطار ناقص 20px فالحرف وقف
    // عند 0.94 من الطبعة والفرق كان بيتعوّض بمسافات أوسع من الطبعة.
    // هدف التبرير والمقاس بقى عرض الإطار الداخلي: الطبعة حبرها ٠٫٠٤٧–٠٫٩٦٠
    // من الصفحة وإطارها ٠٫٠٤٧–٠٫٩٦٠، فالكتلة بتملا الإطار بالظبط. قبل كده
    // كان ٠٫٩٨٧ من الصفحة — ٨٪ أوسع من الطبعة.
    const frameInnerFit = element.clientWidth
    const gapTarget = frameInnerFit > 0 ? frameInnerFit * unitScale : (pageWForFit > 0 ? pageWForFit * 0.987 : element.clientWidth - 20) * unitScale
    // المقاس على 0.902: عند 0.83 كان الحرف ٠٫٩٤ من الطبعة، وعند 0.987 بقى
    // ١٫٠٧ — الهدف اللي بيطلع الحرف في مقاس الطبعة بينهم.
    const inner = frameInnerFit > 0 ? frameInnerFit * unitScale : (pageWForFit > 0 ? pageWForFit * 0.918 : element.clientWidth - 20) * unitScale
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
    // مقاس حرف الورقة لازم يساوي المقاس اللي بنقيس عليه. حلقة الضبط بتكتب
    // مقاسات وسيطة على الورقة، ولما الضبط يستقر على نفس قيمة الـstate، React
    // ما بيعيدش الرندر فالمقاس الوسيط بيفضل مكتوب والهندسة بتتحسب على غيره —
    // النص بيطلع بره الإطار (اتقفش بالأرقام على الجهاز ٢٦ ديسمبر: pageFont
    // 15.3px والهندسة على 26).
    if (pageEl) pageEl.style.fontSize = `${size.toFixed(2)}px`
    const pageScale = 1
    let applied = size
    for (let pass = 0; pass < 4; pass += 1) {
      const lines = textLines()
      if (!lines.length) return
      for (const line of lines) line.style.columnGap = '0px'
      const widest = measureWidest(lines)
      if (!widest) return
      const ratio = inner / widest
      // تشخيص: الضبط بيقيس إيه بالظبط، ومقارنة بالطريقة المصحّحة (fit-content).
      try {
        const saved = lines.map((l) => l.style.cssText)
        for (const l of lines) {
          l.style.width = 'fit-content'
          l.style.justifyContent = 'center'
        }
        const widestText = measureWidest(lines)
        for (let k = 0; k < lines.length; k += 1) lines[k].style.cssText = saved[k] ?? ''
        console.error(
          'QCFFIT2 ' +
            JSON.stringify({
              page,
              pass,
              inner: +inner.toFixed(1),
              widest: +widest.toFixed(1),
              widestText: +widestText.toFixed(1),
              ratio: +ratio.toFixed(4),
              applied: +applied.toFixed(2)
            })
        )
      } catch {
        /* debug */
      }
      if (ratio > 0.99 && ratio < 1.01) break
      // سقف المقاس = ارتفاع الإطار ÷ عدد السطور ÷ نسبة ارتفاع السطر. لو الطبعة
      // حبرها أطول من كده على صفحة معيّنة، السقف بيمنع المقاس يكبر وحبرنا يطلع
      // أقصر من الطبعة (ص٥٧٢: −٤٫٨٪). fh مفتاح لكل صفحة على السقف ده.
      const ceiling =
        (element.clientHeight / QCF_LINES_PER_PAGE / LINE_HEIGHT_RATIO) * (qcfInkFix(page)?.fh ?? 1)
      const next = Math.max(8, Math.min(MAX_SIZE, Math.min(applied * ratio, ceiling)))
      if (Math.abs(next - applied) < 0.05) break
      applied = next
      if (pageEl) pageEl.style.fontSize = `${(applied * (pageScale || 1)).toFixed(2)}px`
    }
    // معايرة تقدّم الحروف: المقاس = المستوى × معامل الصفحة، مقيّد بنطاق
    // ±ADVANCE_CLAMP حوالين الوسيط عشان مفيش صفحة تبان أكبر أو أصغر من
    // جيرانها. التبرير بعد كده زي ما هو، بيمتص باقي فرق السطر.
    const adv = qcfAdvance(page)
    const pageWAdv = box.current?.clientWidth ?? 0
    let fitWant = 0
    let fitLimit = 0
    if (adv && pageWAdv > 0) {
      // المقاس المطلق: قياس ٢٧ ديسمبر أثبت إن خط الصفحة مش بيتحجّم مع عرضها
      // (نفس العرض بالبكسل ٢٦٦٫٤ على صفحة ٢٣٨ وصفحة ٢٩٨)، فالمستوى هو ١٥٫٢
      // نفسه مش (١٥٫٢/٢٧٩)×عرض الصفحة. الضرب في عرض الصفحة كان بيرفع كل مقاس
      // ٦٫٨٪ ويخلّي المعايرة دايمًا فوق الضبط.
      const base = ADVANCE_REF_FONT_PX
      const lo = base * ADVANCE_MEDIAN * (1 - ADVANCE_CLAMP)
      const hi = base * ADVANCE_MEDIAN * (1 + ADVANCE_CLAMP)
      const want = Math.min(Math.max(base * adv, lo), hi)
      // المقاس ما يعلاش عن المقاس اللي بيسيب أوسع سطر جوّه الإطار: صفحة تقرب
      // من عرض الطبعة وحبرُها بره الإطار غلط، وصفحة تبقى أصغر شوية جوّه
      // الإطار صح. applied هنا هو مقاس الضبط اللي اتوصل له قبل المعايرة.
      let candidate = Math.min(want, applied)
      fitWant = want
      fitLimit = applied
      // ولا صفحة تطلع بره ورقها: لو رفع المقاس للحد الأدنى بيطلّع حبر بره
      // صندوق الصفحة، الصفحة تفضل على معاملها هي (أصغر) وتبقى استثناء
      // مُعلن بدل ما نوسّع النطاق للكتاب كله (صفحة ٥٩٣، ٢٧ ديسمبر).
      const pageBoxEl = box.current
      if (pageBoxEl && candidate > 0) {
        const probe = (sz: number): number => {
          if (pageEl) pageEl.style.fontSize = `${sz.toFixed(2)}px`
          const pr = pageBoxEl.getBoundingClientRect()
          let worst = 0
          for (const line of Array.from(element.querySelectorAll<HTMLElement>('.qcf-line'))) {
            let l = Infinity
            let r = -Infinity
            for (const word of Array.from(line.children)) {
              const rect = word.getBoundingClientRect()
              if (!rect.width && !rect.height) continue
              if (rect.left < l) l = rect.left
              if (rect.right > r) r = rect.right
            }
            if (l === Infinity) continue
            worst = Math.max(worst, pr.left - l, r - pr.right)
          }
          return worst
        }
        if (probe(candidate) > 0.5) {
          const own = Math.min(base * adv, applied)
          if (probe(own) <= 0.5) candidate = own
        }
      }
      if (Math.abs(candidate - applied) > 0.05) applied = candidate
      if (pageEl) pageEl.style.fontSize = `${applied.toFixed(2)}px`
    }
    if (pageEl) pageEl.style.fontSize = `${applied.toFixed(2)}px`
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
      const gap = Math.max(0, (gapTarget - natural) / (words.length - 1))
      line.style.columnGap = `${gap.toFixed(2)}px`
    }
    // المقاس اتقفل: نستخزنه بمفتاح التخطيط، وبعد كده الهندسة تتطبق عليه.
    fitScale.current = { key: fitKey, scale: applied }
    applyLineGeom(applied)
    // قياس تشخيصي لصفحة واحدة: المقاس اللي استقر، معامل الصفحة، أوسع سطر طبيعي،
    // وفراغات التبرير الفعلية. بيتقرأ من logcat بـ Sabil.
    let outL = 0
    let outR = 0
    let outT = 0
    let outB = 0
    let pageL = 0
    let pageR = 0
    let pageT = 0
    let pageB = 0
    try {
      const pageRectDbg = box.current?.getBoundingClientRect()
      const frameRectDbg = element.getBoundingClientRect()
      for (const line of Array.from(element.querySelectorAll<HTMLElement>('.qcf-line'))) {
        let l = Infinity
        let r = -Infinity
        let tp = Infinity
        let bt = -Infinity
        for (const word of Array.from(line.children)) {
          const rect = word.getBoundingClientRect()
          if (!rect.width && !rect.height) continue
          if (rect.left < l) l = rect.left
          if (rect.right > r) r = rect.right
          if (rect.top < tp) tp = rect.top
          if (rect.bottom > bt) bt = rect.bottom
        }
        if (l === Infinity) continue
        outL = Math.max(outL, frameRectDbg.left - l)
        outR = Math.max(outR, r - frameRectDbg.right)
        outT = Math.max(outT, frameRectDbg.top - tp)
        outB = Math.max(outB, bt - frameRectDbg.bottom)
        if (pageRectDbg) {
          pageL = Math.max(pageL, pageRectDbg.left - l)
          pageR = Math.max(pageR, r - pageRectDbg.right)
          pageT = Math.max(pageT, pageRectDbg.top - tp)
          pageB = Math.max(pageB, bt - pageRectDbg.bottom)
        }
      }
    } catch {
      /* debug */
    }
    // قياس مرجعي في نفس الجلسة: عرض النص عند ١٥٫٢px بالطريقة المصحّحة
    // (fit-content + توسيط) مع عرض الصفحة في نفس اللحظة، عشان المقارنة مع
    // الويب تبقى بالبكسل المطلق مش بنسبة من عرضين مختلفين.
    let refWidest152 = 0
    let refPageW = 0
    try {
      const pgEl = box.current
      const linesRef = textLines()
      if (pgEl && linesRef.length) {
        const savedAll = linesRef.map((l) => l.style.cssText)
        const savedFont = pgEl.style.fontSize
        pgEl.style.fontSize = '15.2px'
        for (const l of linesRef) {
          l.style.width = 'fit-content'
          l.style.position = ''
          l.style.top = ''
          l.style.left = ''
          l.style.right = ''
          l.style.transform = ''
          l.style.columnGap = '0px'
          l.style.justifyContent = 'center'
        }
        refWidest152 = measureWidest(linesRef)
        refPageW = pgEl.clientWidth
        pgEl.style.fontSize = savedFont
        for (let k = 0; k < linesRef.length; k += 1) linesRef[k].style.cssText = savedAll[k] ?? ''
      }
    } catch {
      /* debug */
    }
    try {
      const pgEl = box.current
      const linesDbg = textLines()
      const gaps = linesDbg
        .map((l) => parseFloat(l.style.columnGap || '0'))
        .filter((v) => Number.isFinite(v))
        .sort((x, y) => x - y)
      console.error(
        'QCFFIT ' +
          JSON.stringify({
            page,
            pageW: +(pgEl?.clientWidth ?? 0).toFixed(1),
            size: +applied.toFixed(2),
            adv: adv ?? null,
            want: +fitWant.toFixed(2),
            ref152: +refWidest152.toFixed(1),
            refPageW: +refPageW.toFixed(1),
            fitLimit: +fitLimit.toFixed(2),
            frameW: +(element.clientWidth * unitScale).toFixed(1),
            natural: +measureWidest(linesDbg).toFixed(1),
            gapMin: gaps.length ? +gaps[0].toFixed(2) : null,
            gapMed: gaps.length ? +gaps[Math.floor(gaps.length / 2)].toFixed(2) : null,
            gapMax: gaps.length ? +gaps[gaps.length - 1].toFixed(2) : null,
            rows: linesDbg.length,
            // خروج الحبر بره الإطار بأي اتجاه، بالبكسل (موجب = بره).
            outL: +outL.toFixed(1),
            outR: +outR.toFixed(1),
            outT: +outT.toFixed(1),
            outB: +outB.toFixed(1),
            // نفس القياس على صندوق الصفحة نفسه (الحد اللي بيرسم عنده الإطار).
            pageL: +pageL.toFixed(1),
            pageR: +pageR.toFixed(1),
            pageT: +pageT.toFixed(1),
            pageB: +pageB.toFixed(1)
          })
      )
    } catch {
      /* debug */
    }

    // الضبط بيقيس موضع الإطار وقت ما بيشتغل، والهندسة (applyLineGeom) بتتحسب من
    // نفس الموضع. لو الإطار اتحرك بعد كده — سكرول بار ظهر بعد أول paint عند ١٤٠٪،
    // أو transition الـpadding لسه بيلعب — النص بيفضل في مكانه القديم ويطلع بره
    // الإطار. اتقفش بالأرقام على الجهاز ٢٦ ديسمبر: fit-exit سجّل frame.right
    // ٣٦٩٫٣ والحبر في الاسكرين شوت وقف عند ١٠٤٠px (٣٦٩٫٨) مقابل إطار ٣٦٠٫٩.
    // فبنقيس تاني بعد ما الحركة تستقر، ولو الإطار اتحرك بنعيد تطبيق الهندسة على
    // نفس المقاس ونعيد الضبط مرة (بسقف nudgeTries).
    const probe = element.getBoundingClientRect()
    window.setTimeout(() => {
      const el = frame.current
      if (!el) return
      const now = el.getBoundingClientRect()
      const dx = now.left - probe.left
      const dw = now.width - probe.width
      const dy = now.top - probe.top
      const dh = now.height - probe.height
      const moved = Math.abs(dx) > 0.5 || Math.abs(dw) > 0.5 || Math.abs(dy) > 0.5 || Math.abs(dh) > 0.5

      if (!moved) return
      applyLineGeom(applied)
      if (nudgeTries.current < 3) {
        nudgeTries.current += 1
        setNudge((n) => n + 1)
      }
    }, 900)
    if (
      (Math.abs(element.clientWidth - startFrameW) > 0.5 ||
        Math.abs(element.clientHeight - startFrameH) > 0.5) &&
      nudgeTries.current < 3
    ) {
      nudgeTries.current += 1
      window.requestAnimationFrame(() => setNudge((n) => n + 1))
    } else {
      nudgeTries.current = 0
    }
  }, [applyLineGeom])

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
      // تباعد الطبعة للصفحة القصيرة (inkfix.lh) بدل شبكة ثابتة ٤٫٩٪: صفحة ١
      // طلعت ٠٫٠٥٢٥ مقابل ٠٫٠٤٢٣ للطبعة (+٦٪) بالشبكة الثابتة.
      const lhFix = qcfInkFix(page)?.lh
      const slotPx = lhFix ? lhFix * pageEl.clientHeight : lineSlot
      // سطر الشريط لازم ياخد ارتفاع الشريط كامل، وإلا الشريط يفيض على السطر
      // اللي بعده ويزح الكتلة (ارتفاع الشريط بقى من الطبعة ٠٫٠٥٥٢).
      const bandLineH = Math.max(slotPx, 0.0552 * pageEl.clientHeight)
      // bl: مسافة إضافية لسطر البسملة (نسبة من ارتفاع الصفحة). الطبعة بتدي
      // البسملة مساحة أطول من مسافة السطر، فاللي تحتها بيطلع أعلى من مكانه.
      const blFix = (qcfInkFix(page)?.bl ?? 0) * pageEl.clientHeight
      for (const line of lines) {
        let h = slotPx
        if (line.querySelector('.qcf-band')) h = bandLineH
        else if (blFix > 0 && line.querySelector('.qcf-bismillah')) h = slotPx + blFix
        line.style.height = `${h.toFixed(1)}px`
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
    // كل بسملة على الصفحة بتتظبط لوحدها. قبل كده كان `querySelector` بيلقط
    // أول بسملة بس، فالبسملة التانية والتالتة (صفحات ٥٨٧ و٥٩٥–٦٠٤) كانت
    // بترندر بالمقاس الافتراضي — حوالي نص مقاس الطبعة — وده كان أوضح فرق
    // بصري في المقارنة مع المطبوع.
    const basmalaLines = Array.from(
      frameEl.querySelectorAll<HTMLElement>('.qcf-bismillah')
    ).map((el) => el.closest<HTMLElement>('.qcf-line'))
    const pageWLayout = box.current?.clientWidth ?? 0
    if (pageWLayout > 0) {
      // البسملة: الطبعة حبرها ٠٫٧٨٣ من عرض الصفحة (قياس مرجع ص٥٠: من ٠٫١٠٨٣
      // لـ٠٫٨٩١٧). قبل كده ٠٫٠٧٧٦ كان بيدي ٠٫٧١٦، يعني ٩٪ أصغر.
      const next = Math.max(8, Math.min(300, 0.0848 * pageWLayout))
      for (const line of basmalaLines) {
        if (line) line.style.fontSize = `${next.toFixed(2)}px`
      }
      // المقاس ده تقدير ثابت (٨٫٤٨٪ من عرض الصفحة) وبيقفل الموضوع: البسملة
      // بتطلع أوسع من الطبعة لأن صندوقها flex بياخد عرض السطر والنص بيزيد
      // عنه. الطبعة هي المرجع: بنقيس عرض النص الفعلي (scrollWidth للكلمة) ونضرب
      // المقاس في نسبة عرض حبر الطبعة لنفس السطر.
      const rowsB = qcfInkFix(page)?.rows ?? qcfLines(page)
      const fixB = qcfInkFix(page)
      const dlB = fixB ? (fixB.dl ?? 0) : DEFAULT_LEFT_EXTEND
      const bwB = fixB?.bw ?? 0.925
      const allLinesB = Array.from(frameEl.querySelectorAll<HTMLElement>('.qcf-line'))
      for (const line of basmalaLines) {
        if (!line || !rowsB) continue
        const idx = allLinesB.indexOf(line)
        const row = idx >= 0 ? rowsB[idx] : null
        if (!row || row.length < 3) continue
        const targetWB = ((row[2] - (row[1] - dlB)) * pageWLayout) / bwB
        const wordEl = line.children[0] as HTMLElement | undefined
        // عرض النص نفسه مش عرض الصندوق: عنصر flex بيملا السطر، فـscrollWidth
        // بيرجع عرض الصندوق. Range على محتوى الكلمة بيرجع عرض النص الحقيقي.
        let textW = 0
        if (wordEl) {
          const range = document.createRange()
          range.selectNodeContents(wordEl)
          textW = range.getBoundingClientRect().width
        }
        if (!(textW > 0)) textW = wordEl?.scrollWidth || 0
        const curB = parseFloat(getComputedStyle(line).fontSize) || 0
        if (curB > 0 && textW > 0 && targetWB > 0) {
          line.style.fontSize = `${Math.max(8, Math.min(400, (curB * targetWB) / textW)).toFixed(2)}px`
        }
      }
      // لو البسملة أوسع من ٠٫٩٢ من عرض الإطار، نقصّها: الطبعة سطورها جوه
      // الإطار وبينهم هامش (ص٢: البسملة ٠٫١١–٠٫٨٩ والإطار ٠٫٠٤٩–٠٫٩٤٥).
      const frRect = frameEl.getBoundingClientRect()
      const unitNow = frameEl.offsetWidth > 0 ? frRect.width / frameEl.offsetWidth : 1
      const limit = frameEl.clientWidth * 0.92 * unitNow
      if (limit > 0) {
        for (const line of basmalaLines) {
          if (!line) continue
          const w = line.getBoundingClientRect().width
          if (w > limit + 0.5) {
            const cur = parseFloat(getComputedStyle(line).fontSize) || 0
            if (cur > 0) line.style.fontSize = `${Math.max(8, cur * (limit / w)).toFixed(2)}px`
          }
        }
      }
    }
    if (!band) return
    // كل شريط على الصفحة بيتظبط لوحده: صفحات 587 و589-604 فيها سورتين أو
    // تلاتة، وكان الكود بيظبط أول شريط بس. الشرائط التانية كانت بتفضل
    // بارتفاعها المضمّن 4% من سطرها (٢px) واسمها بيطلع بره الشريط، فحبر
    // سطرين بيلزق في شريط واحد وعدد الشرائط يطلع أقل من الطبعة بواحد.
    const allBands = Array.from(frameEl.querySelectorAll<HTMLElement>('.qcf-band'))
    const pageH = box.current?.clientHeight ?? 0
    const pageHBox = pageH
    // ارتفاع شريط السورة من الطبعة: حبر الشريط ٠٫٠٤٠٣ من ارتفاع الصفحة على كل
    // الصفحات اللي فيها سورة (قياس على صور المرجع الـ٦٠٤)، والحبر جوه العنصر
    // ٧٣٪ منه. كان ٠٫٠٤ من العنصر = حبر ٠٫٠٢٩ — أي ٧٢٪ من الطبعة، وده اللي
    // كان بيزح كل اللي تحت الشريط.
    const bandFrac = 0.0552 * (qcfInkFix(page)?.bh ?? 1)
    const bandBoxH = Math.min(pageHBox > 0 ? bandFrac * pageHBox : lineSlot, Math.max(lineSlot, pageHBox * 0.06))
    const slotH = frameH / QCF_LINES_PER_PAGE
    const bandCount = allBands.length || 1
    // الفراغ ده لصفحة فيها شريط واحد. صفحات السور المتعددة ليها شبكة تانية،
    // والتجربة ورّت إن الفراغ فيها بيزح الشرائط التانية لتحت.
    const bandGap = bandCount === 1 ? 0.016 * pageH : 0
    const padTop = parseFloat(getComputedStyle(frameEl).paddingTop) || 0
    const canvas = document.createElement('canvas')
    canvas.width = 1800
    canvas.height = 1000
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    for (const bandEl of allBands) {
      const header = bandEl.querySelector<HTMLElement>('.qcf-surah_header')
      // عرض شريط الطبعة: الشريط بياخد عرض الصفحة تقريبًا (٠٫٠٥–٠٫٩٥)، مش
      // ٠٫٧٠٨ اللي كان محسوب من غير قياس — الفرق باين في المقارنة.
      bandEl.style.width = `${(0.9 * pageW).toFixed(1)}px`
      bandEl.style.borderRadius = '2px'
      bandEl.style.height = `${bandBoxH.toFixed(1)}px`
      // سطر الشريط بياخد ارتفاع الشريط بالظبط: من غير كده السطر بيطلع أطول من
      // الشريط (٠٫٠٧١ من الصفحة مقابل ٠٫٠٤٠٣ حبر الطبعة) وبياكل مسافة من
      // توزيع space-between، فاللي تحت الشريط بيتزح (ص٥٧٧).
      const bandLineEl = bandEl.closest<HTMLElement>('.qcf-line')
      if (bandLineEl) bandLineEl.style.height = `${bandBoxH.toFixed(1)}px`
      bandEl.style.borderStyle = 'solid'
      // لون الطبعة: إطار فاتح، مش وردي تشخيصي — الحدود الغامقة كانت بتبان للمستخدم.
      bandEl.style.borderColor = '#8FA98F'
      bandEl.style.borderWidth = `${Math.max(1, (0.0037 * pageW)).toFixed(1)}px`
      // إطار الطبعة المزخرف: خطين حوالين الشريط (ذهبي ثم وردي) بفراغ أبيض
      // بينهم — من غير ما نغيّر مقاس الشريط نفسه.
      // زخرفة الطبعة: شريط ذهبي متكرر على الحافة العلوية، وتفريعة صغيرة في
      // الأربع زوايا. SVG مضمّن، فمفيش ملفات ولا طلبات شبكة.
      const gold = '#c9a24a'
      const strip = `<svg xmlns='http://www.w3.org/2000/svg' width='26' height='9' viewBox='0 0 26 9'>` +
        `<path d='M0 4.5h5M12 4.5h2M21 4.5h5' stroke='${gold}' stroke-width='0.9'/>` +
        `<circle cx='8.5' cy='4.5' r='1.3' fill='${gold}'/>` +
        `<path d='M16.5 2.2l2.3 2.3-2.3 2.3-2.3-2.3z' fill='none' stroke='${gold}' stroke-width='0.9'/>` +
        `</svg>`
      const cornerL = `<svg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 18 18'>` +
        `<path d='M1 17V6c0-3 2-5 5-5h6' fill='none' stroke='${gold}' stroke-width='1'/>` +
        `<path d='M4 17V8c0-2 1.5-4 4-4h4' fill='none' stroke='${gold}' stroke-width='0.7'/>` +
        `<circle cx='5' cy='5' r='1.4' fill='${gold}'/>` +
        `</svg>`
      const cornerR = `<svg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 18 18'>` +
        `<path d='M17 17V6c0-3-2-5-5-5H6' fill='none' stroke='${gold}' stroke-width='1'/>` +
        `<path d='M14 17V8c0-2-1.5-4-4-4H6' fill='none' stroke='${gold}' stroke-width='0.7'/>` +
        `<circle cx='13' cy='5' r='1.4' fill='${gold}'/>` +
        `</svg>`
      const uri = (svg: string): string => `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`
      bandEl.style.backgroundImage = [uri(strip), uri(cornerL), uri(cornerR), uri(cornerL), uri(cornerR)].join(', ')
      bandEl.style.backgroundRepeat = 'repeat-x, no-repeat, no-repeat, no-repeat, no-repeat'
      bandEl.style.backgroundPosition = 'top 4px left 0, left 3px top 2px, right 3px top 2px, left 3px bottom 2px, right 3px bottom 2px'
      bandEl.style.backgroundSize = `auto ${Math.max(4, (0.0075 * pageW)).toFixed(1)}px, auto auto, auto auto, auto auto, auto auto`
      bandEl.style.boxShadow = [
        `0 0 0 ${(0.0022 * pageW).toFixed(1)}px #ffffff`,
        `0 0 0 ${(0.0044 * pageW).toFixed(1)}px #c9a24a`,
        `0 0 0 ${(0.0066 * pageW).toFixed(1)}px #ffffff`,
        `0 0 0 ${(0.0088 * pageW).toFixed(1)}px #d98fa6`
      ].join(', ')
      // كل شريط بياخد سطر لوحده بارتفاع الشريط نفسه، وموضعه الرأسي من الطبعة
      // زي أي سطر (applyLineGeom في آخر الدالة). قبل كده سطر الشريط كان
      // بيفضل في التدفق (position: relative) فشريط السورة التانية على
      // الصفحات متعددة الشرائط كان بيتزح لآخر الإطار ويزيد عليه إزاحة
      // الهندسة، فيطلع بره الصفحة أصلاً ومش بيتقاس خالص.
      const bandLine = bandEl.parentElement
      const bandLineIndex = bandLine
        ? Array.prototype.indexOf.call(bandLine.parentElement?.children ?? [], bandLine)
        : -1
      // شريط واحد وهو أول سطر (صفحة ١): التدفق بيوصله صح وده اللي كل الصفحات
      // بشريط واحد متقاسة عليه. أي شريط تاني — سواء صفحة بأكتر من شريط أو
      // شريط جوه الصفحة (٥٨٩ و٥٩٣ عندهم شريط واحد في السطر التالت) — بياخد
      // موضعه من الطبعة مطلق.
      const flowBand = bandCount === 1 && bandLineIndex === 0
      if (bandLine && flowBand) {
        // صفحة بشريط واحد: الشريط أول سطر في الإطار فالتدفق بيوصله صح،
        // وده السلوك اللي كل الصفحات بشريط واحد متقاسة عليه. تحويله لموضع
        // مطلق زحزح صفوف صفحة ١ بحوالي ٠٫٠٣، فسبناه زي ما هو.
        bandLine.style.height = `${(Math.max(bandBoxH, slotH) + bandGap).toFixed(1)}px`
        bandLine.style.alignItems = 'center'
        bandLine.style.position = 'relative'
        bandEl.style.position = 'absolute'
        bandEl.style.left = '50%'
        bandEl.style.transform = 'translateX(-50%)'
        bandEl.style.top = `${(-padTop).toFixed(1)}px`
      } else if (bandLine) {
        // صفحة بأكتر من شريط: كل شريط سطره لوحده بارتفاع الشريط، وموضعه من
        // الطبعة زي أي سطر (applyLineGeom في آخر الدالة).
        bandLine.style.height = `${(bandBoxH + bandGap).toFixed(1)}px`
        bandLine.style.alignItems = 'center'
        bandLine.style.justifyContent = 'center'
        bandLine.style.position = 'absolute'
        bandEl.style.position = 'relative'
        bandEl.style.left = '0'
        bandEl.style.transform = ''
        bandEl.style.top = '0'
      }
      if (!header || !ctx) continue
      const glyph = (header.textContent ?? '').trim()
      if (!glyph) continue
      const family = getComputedStyle(header).fontFamily || 'QCF4_QBSML'
      ctx.clearRect(0, 0, canvas.width, canvas.height)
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
      if (maxX < 0 || maxY < 0) continue
      const inkW = maxX - minX + 1
      const inkH = maxY - minY + 1
      // مقاس اسم السورة من الطبعة: ارتفاع حبره 0.90 من ارتفاع الشريط، وعرضه
      // 0.22 من عرض الشريط، وأي النسبتين أصغر هي اللي بتحكم.
      const bandH = bandBoxH
      const bandW = 0.915 * pageW
      // عرض اسم السورة من الطبعة: حبره ٠٫٢٠٩ من عرض الصفحة (مرجع ص٥٠:
      // ٠٫٣٩٢٦-٠٫٦٠١٩). قبل كده سقف العرض كان ٠٫٢٠١ وكان سقف الارتفاع بيحكم
      // قبله، فالاسم طلع ٠٫١٨٧ — ٤٥px أضيق من الطبعة على كل صفحة سورة.
      const byHeight = (100 * 1.0 * bandH) / inkH
      // عرض اسم السورة = عرض حبره في الطبعة لنفس الشريط (من صفوفها)، مش نسبة
      // ثابتة ٠٫٢٠٩: على ٥٩٧ الطبعة ٠٫١٧٩ وإحنا كنا ٠٫٢٢٨، فطرفه بيزيد ٠٫٠٣١.
      const bandRows = qcfInkFix(page)?.rows ?? qcfLines(page)
      let nameW = 0.209
      if (bandRows && bandLineIndex >= 0 && bandRows[bandLineIndex]) {
        const row = bandRows[bandLineIndex]
        if (row && row.length >= 3 && row[2] > row[1]) nameW = row[2] - row[1]
      }
      const byWidth = (100 * nameW * pageW) / inkW
      header.style.fontSize = `${Math.min(byHeight, byWidth).toFixed(2)}px`
      header.style.lineHeight = '1'
      header.style.transform = ''
    }
    // الشرائط اتغيّر ارتفاعها فوق، فالهندسة لازم تتحسب تاني على الارتفاع
    // النهائي: موضع كل سطر شريط = مركز سطر الطبعة ناقص نص ارتفاعه. الصفحات
    // بشريط واحد مش محتاجة ده (وبتتكسر لو اتعمل).
    const firstLineHasBand = Boolean(frameEl.querySelector('.qcf-line')?.querySelector('.qcf-band'))
    if (!(bandCount === 1 && firstLineHasBand)) {
      applyLineGeom(0)
    }
  }, [applyLineGeom])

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
    // منفذ تشخيصي: سكربت الإثبات بينادي إعادة الضبط بعد ما يحطّ عرض سطر
    // مضمّن، عشان يشوف إذا المقاس بيتأثر بالهندسة ولا لأ (خطوة ١).
    ;(window as unknown as { __qcfRefit?: () => void }).__qcfRefit = () => {
      fitWidth()
      fitHeader()
    }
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
      fontGen.current += 1
      fitScale.current = null
      corrections.current = 0
      run()
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
      observer?.disconnect()
    }
  }, [ready, page, layout, fitWidth, fitHeader, nudge])

  const selectedKey = selectedAyah ? `${selectedAyah.sura}:${selectedAyah.aya}` : null

  if (failed) {
    return (
      <div className="qcf-page qcf-loading" ref={box} data-paper={paper}>
        <div className="qcf-fail">
          <span className="muted small">
            صفحة المصحف بتنزّل خطها أول مرة، والتنزيل ما كمّلش. اتأكد من الإنترنت وكرّر.
          </span>
          <button
            type="button"
            className="ghost-button small"
            onClick={() => setAttempt((n) => n + 1)}
          >
            أعد المحاولة
          </button>
        </div>
      </div>
    )
  }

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
      style={{ fontSize: `${size.toFixed(2)}px` }}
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
                  border: '0.37% solid #8FA98F',
                  boxShadow: 'none',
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
