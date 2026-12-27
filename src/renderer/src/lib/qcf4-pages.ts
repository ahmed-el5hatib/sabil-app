import type { QcfPage } from '../../../shared/qcf4'
import framesData from '../../../shared/content/qcf4/frames.json'
import blocksData from '../../../shared/content/qcf4/blocks.json'
import linesData from '../../../shared/content/qcf4/lines.json'
import inkfixData from '../../../shared/content/qcf4/inkfix.json'
import advanceData from '../../../shared/content/qcf4/advance.json'

/**
 * Vite بيحوّل import.meta.glob وقت البناء. بنكتبه بالشكل ده عشان الملف ده
 * بيتّرجم كمان في مشروع أندرويد، اللي مش بيحمّل أنواع vite/client.
 */
type GlobImportMeta = {
  glob: (pattern: string) => Record<string, () => Promise<{ default: QcfPage }>>
}

/**
 * تحميل صفحات QCF4 عند الطلب.
 *
 * الـ٦٠٤ صفحة كل واحدة ملف JSON صغير (~٣٠ كيلوبايت)، وVite بيعملها chunks
 * منفصلة، فاللي بيتحمّل هو صفحة اللي بيقراها بس. الكاش بيمنع إعادة التحميل
 * لما المستخدم يتنقّل بين الصفحات.
 */
const loaders = (import.meta as unknown as GlobImportMeta).glob(
  '../../../shared/content/qcf4/pages/*.json'
)

const cache = new Map<number, QcfPage>()

const keyFor = (page: number): string =>
  `../../../shared/content/qcf4/pages/${String(page).padStart(3, '0')}.json`

export function qcfPageCached(page: number): QcfPage | null {
  return cache.get(page) ?? null
}

export async function loadQcfPage(page: number): Promise<QcfPage | null> {
  const hit = cache.get(page)
  if (hit) return hit
  const load = loaders[keyFor(page)]
  if (!load) return null
  const mod = await load()
  const data = mod.default
  cache.set(page, data)
  return data
}

/**
 * حدود كتلة النص في الطبعة لصفحة فيها رأس سورة: [أول حبر، آخر حبر، عدد
 * السطور] كنسبة من ارتفاع الصفحة، مقاسة من صورة المرجع. null للصفحات
 * العادية.
 *
 * الرقم لازم يتاح من نفس مسار تحميل الصفحات في كل بناء: الديسكتوب بيضمّه،
 * وأندرويد بيجيبه من qcf4/frames.json.
 */
export function qcfFrame(page: number): number[] | null {
  const map = framesData as Record<string, number[]>
  return map[String(page)] ?? null
}


/**
 * حدود حبر النص في الطبعة لكل صفحة: [أول حبر، آخر حبر] كنسبة من ارتفاع
 * الصفحة، مقاسة من صورة المرجع.
 */
export function qcfBlock(page: number): number[] | null {
  const map = blocksData as Record<string, number[]>
  return map[String(page)] ?? null
}


/**
 * تصحيح الحبر المقيس من بره التطبيق (scripts/qcf4-ink-calibrate.py): لكل صفحة
 * ارتفاع حبر السطر المطلوب كنسبة من ارتفاع الصفحة (ih)، وهندسة كل سطر بعد
 * التصحيح [مركز رأسي، أول الحبر، آخر الحبر].
 *
 * ده قياس بكسلات من نفس مسار البوابة، مش تقدير: التطبيق مكانش شايف بكسلاته،
 * فكان بيصحّح على تقدير صندوق حبره. الصفحات اللي مش هنا بتفضل على lines.json.
 */
export type QcfInkFix = {
  ih?: number
  /** إزاحة رأسية واحدة للصفحة كلها (نسبة من ارتفاع الصفحة). */
  dy?: number
  /** إزاحة أفقية واحدة للصفحة كلها (نسبة من عرض الصفحة). */
  dx?: number
  /** توسيع يمين السطور (نسبة من عرض الصفحة). */
  dw?: number
  /** امتداد إضافي لنهاية السطر (الشمال) — بيتخطى الافتراضي العام. */
  dl?: number
  /** معامل مقاس للصفحة القصيرة (١ = من غير تعديل). */
  fs?: number
  /** حشو زيادة فوق/تحت إطار الصفحة القصيرة (نسبة من ارتفاع الصفحة). */
  pdt?: number
  pdb?: number
  /** مسافة ثابتة بين السطور (نسبة من ارتفاع الصفحة) للصفحة القصيرة. */
  lh?: number
  /** معامل عرض البسملة: ١ = خُد عرض حبر الطبعة زي ما هو. */
  bw?: number
  /** علم: الحرف بيكبر على الصفحة دي، فالسطر محتاج ضغط أفقي عند الطبعة. */
  fh?: number
  /** مسافة إضافية لسطر البسملة (نسبة من ارتفاع الصفحة). */
  bl?: number
  /** معامل ارتفاع شريط السورة (١ = ٠٫٠٥٥٢ من الصفحة زي الطبعة). */
  bh?: number

  rows?: number[][]
  /** التصحيح بمفتاح نص السطر (نص الـDOM نفسه) — مفيش فهرس يتزح. */
  rowsByText?: Record<string, number[]>
}

export function qcfInkFix(page: number): QcfInkFix | null {
  const map = inkfixData as Record<string, QcfInkFix>
  return map[String(page)] ?? null
}

/**
 * هندسة سطور الطبعة لكل صفحة: [[مركز السطر, أول الحبر, آخر الحبر], ...] كنسبة
 * من الصفحة، مستخرجة من صور المرجع بـ scripts/qcf4-line-geometry.py.
 * ٦٠٣ صفحة من ٦٠٤ (صفحة ٥٧٢ مستبعدة: عدد شرائطها مش مطابق).
 */
/**
 * معامل تقدّم الحروف لكل صفحة: عرض الطبعة ÷ عرض نصنا عند ١٥٫٢px، مقيس على
 * الويب لكل الصفحات اللي عندها سطور نصية كفاية، ومصحّح بمعامل الجهاز ٠٫٩٢٩٤
 * (ده نسبة عرض الصفحة ٢٧٩/٣٠٠: الرِفّان متطابقان على ٣٠ صفحة بفارق ٠٫٠٢٪).
 * ٥٩٩ صفحة؛ الصفحات القصيرة (١، ٢، ٦٠٢، ٦٠٣، ٦٠٤) مش داخلة.
 */
export const ADVANCE_MEDIAN = 1.0299
/** مقاس المرجع اللي اتقاس عليه المعامل، وعرض صفحته. */
export const ADVANCE_REF_FONT_PX = 15.2
export const ADVANCE_REF_PAGE_W = 279

export function qcfAdvance(page: number): number | null {
  const map = advanceData as Record<string, number>
  const v = map[String(page)]
  return typeof v === 'number' ? v : null
}

export function qcfLines(page: number): number[][] | null {
  const map = linesData as Record<string, number[][]>
  return map[String(page)] ?? null
}
