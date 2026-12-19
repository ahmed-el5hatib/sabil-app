/**
 * عدّاد الأذكار اليومي: كل ذكر مربوط بقسمه.
 *
 * أذكار الصباح والمساء فيهم نفس نصوص الأذكار بنفس المعرّفات، فلو العدّاد
 * بالمعرّف لوحده، اللي يخلّص الصباح يلاقي المساء «خلص» من غير ما قاله.
 * السجلّات القديمة اتكتبت بالمعرّف لوحده، وبنعتبرها من الصباح (القسم اللي
 * كانت فيه قبل التقسيم).
 */
export function adhkarCountKey(categoryId: string, itemId: string): string {
  return `${categoryId}:${itemId}`
}

export function readAdhkarCount(
  counts: Record<string, number>,
  categoryId: string,
  itemId: string
): number {
  const scoped = counts[adhkarCountKey(categoryId, itemId)]
  if (scoped !== undefined) return scoped
  if (categoryId === 'morning') return counts[itemId] ?? 0
  return 0
}

export function writeAdhkarCount(
  counts: Record<string, number>,
  categoryId: string,
  itemId: string,
  value: number
): Record<string, number> {
  return { ...counts, [adhkarCountKey(categoryId, itemId)]: value }
}
