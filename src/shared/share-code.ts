/**
 * استخراج كود المشاركة من نص المستخدم.
 *
 * الكود بيتكتب `سبيل:xxxx` أو `سبيل-ختمة:xxxx`، والمستخدم بيلزق اللي وصله:
 * رسالة فيها كلام قبل الكود وبعده، أو سطر اتقسم على سطرين، أو البادئة اتكتبت
 * غلط («ختمه» بدل «ختمة»). بدل ما نطابق البادئة بالحرف، بناخد أطول مقطع من
 * حروف الـbase64url — ده الجزء اللي بيتفكّ لوحده.
 */
const PAYLOAD_RUN = /[A-Za-z0-9_-]{16,}/g

export function extractShareCodePayload(text: string): string | null {
  // المسافات بتتشال الأول: الكود اللي بيتقسم على سطرين في رسالة لازم يتلزق
  // تاني. الحروف العربية بتقطع المقطع، فالكلام اللي حوالين الكود مش بيخليه.
  const matches = String(text ?? '')
    .replace(/\s+/g, '')
    .match(PAYLOAD_RUN)
  if (!matches || matches.length === 0) return null
  return matches.reduce((longest, current) => (current.length > longest.length ? current : longest), '')
}
