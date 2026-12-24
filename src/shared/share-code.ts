/**
 * استخراج كود المشاركة من نص المستخدم.
 *
 * الكود بيتكتب `سبيل:xxxx` أو `سبيل-ختمة:xxxx`، والمستخدم بيلزق اللي وصله:
 * رسالة فيها كلام قبل الكود وبعده، أو سطر اتقسم على سطرين، أو البادئة اتكتبت
 * غلط («ختمه» بدل «ختمة»). بدل ما نطابق البادئة بالحرف، بناخد أطول مقطع من
 * حروف الـbase64url — ده الجزء اللي بيتفكّ لوحده.
 */
const PAYLOAD_RUN = /[A-Za-z0-9_-]{16,}/g

function longestRun(text: string): string | null {
  const matches = text.match(PAYLOAD_RUN)
  if (!matches || matches.length === 0) return null
  return matches.reduce((longest, current) => (current.length > longest.length ? current : longest), '')
}

export function extractShareCodePayload(text: string): string | null {
  const raw = String(text ?? '')
  // الأول المقطع زي ما هو. شيل المسافات قبل التدوير بيلزق أي حروف لاتينية
  // قصيرة حوالين الكود (زي «x» أو «id») بالكود نفسه، فيطلع كود غلط.
  const direct = longestRun(raw)
  if (direct) return direct
  // ولو مفيش: يبقى الكود نفسه اتقسم على سطرين أو اتكتب بمسافات جوّاه،
  // وده اللي بيتصلّح بشيل المسافات.
  return longestRun(raw.replace(/\s+/g, ''))
}
