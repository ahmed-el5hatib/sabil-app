import type { QcfPage } from '../../../shared/qcf4'
import framesData from '../../../shared/content/qcf4/frames.json'
import blocksData from '../../../shared/content/qcf4/blocks.json'
import linesData from '../../../shared/content/qcf4/lines.json'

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
 * هندسة سطور الطبعة لكل صفحة: [[مركز السطر, أول الحبر, آخر الحبر], ...] كنسبة
 * من الصفحة، مستخرجة من صور المرجع بـ scripts/qcf4-line-geometry.py.
 * ٦٠٣ صفحة من ٦٠٤ (صفحة ٥٧٢ مستبعدة: عدد شرائطها مش مطابق).
 */
export function qcfLines(page: number): number[][] | null {
  const map = linesData as Record<string, number[][]>
  return map[String(page)] ?? null
}
