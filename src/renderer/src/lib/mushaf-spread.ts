/**
 * صفحتين متقابلتين في ملء الشاشة.
 *
 * صفحة QCF طويلة: عرضها حوالي ٠٫٦٤ من ارتفاعها. فصفحتين + الفاصل بينهم
 * محتاجين نسبة عرض/ارتفاع حوالي ١٫٣ على الأقل. لو الشاشة أضيق من كده،
 * الصفحة الواحدة بتاخد العرض كله أحسن من صفحتين مقصوصين أو صغيرين.
 */
export const SPREAD_MIN_ASPECT = 1.32
export const SPREAD_GAP = 10

export function shouldShowSpread(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return false
  if (width <= 0 || height <= 0) return false
  return width / height >= SPREAD_MIN_ASPECT
}

/** رقم الصفحة اللي على الشمال (الصفحة اللي بعد الحالية)، أو null لو مفيش. */
export function leftPageOf(page: number, pageCount: number): number | null {
  const next = page + 1
  return next <= pageCount ? next : null
}
