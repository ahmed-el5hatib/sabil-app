/// <reference types="vite/client" />
import type { QcfPage } from '../../../shared/qcf4'

/**
 * تحميل صفحات QCF4 عند الطلب.
 *
 * الـ٦٠٤ صفحة كل واحدة ملف JSON صغير (~٣٠ كيلوبايت)، وVite بيعملها chunks
 * منفصلة، فاللي بيتحمّل هو صفحة اللي بيقراها بس. الكاش بيمنع إعادة التحميل
 * لما المستخدم يتنقّل بين الصفحات.
 */
const loaders = import.meta.glob('../../../shared/content/qcf4/pages/*.json')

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
  const mod = (await load()) as { default: QcfPage }
  const data = mod.default
  cache.set(page, data)
  return data
}
