#!/usr/bin/env node
/**
 * يبني NOTICE.md من docs/third-party-sources.json.
 *
 * القاعدة: NOTICE.md ملف مولّد. أي تعديل يدوي بيتمسح في أول تشغيل، والمصدر
 * الوحيد هو الـJSON اللي كل النسخ بتقرا منه.
 *
 *   npm run notice
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const SOURCE = 'docs/third-party-sources.json'
const OUTPUT = 'NOTICE.md'

const raw = readFileSync(SOURCE, 'utf8')
const data = JSON.parse(raw)
const digest = createHash('sha256').update(raw).digest('hex').slice(0, 12)

const distLabel = (value) => {
  const v = String(value ?? '').trim()
  if (!v) return 'غير محدد'
  if (/^bundled/i.test(v)) return `مشحون مع التطبيق — ${v}`
  if (/^build-time|built at package time/i.test(v)) return `بيتبني وقت الحزمة — ${v}`
  if (/^runtime|fetched at runtime/i.test(v)) return `بيتحمّل وقت التشغيل — ${v}`
  return v
}

const isHeld = (c) => {
  const status = String(c?.verified?.status ?? '')
  return /not verified/i.test(status) || /unverified/i.test(String(c?.licence ?? ''))
}

// مكوّن مشحون لكن ترخيصه مش موثّق: بنقول ده بالنص، مش بنوصفه كمفتوح.
const isUndocumented = (c) => isHeld(c) && !/^(none|held)\b/i.test(String(c?.distribution?.desktop ?? ''))

const forDesktop = (data.components ?? []).filter((c) => {
  const d = c?.distribution?.desktop
  return d && !/^none$/i.test(String(d))
})

const undocumented = forDesktop.filter(isUndocumented)
const held = forDesktop.filter((c) => isHeld(c) && !isUndocumented(c))
const shipped = forDesktop.filter((c) => !isHeld(c))

const lines = []
const push = (...xs) => lines.push(...xs)

push(
  '# إشعارات المصادر الخارجية — سبيل',
  '',
  '> ملف مولّد. ممنوع التعديل اليدوي: المصدر الوحيد هو `docs/third-party-sources.json`،',
  '> وإعادة التوليد بـ`npm run notice`.',
  '',
  `- المصدر: \`${SOURCE}\` (بصمة الملف \`${digest}\`، آخر تحقق من التراخيص: ${data.generated ?? 'غير مذكور'})`,
  `- المكوّنات في هذه النسخة: ${forDesktop.length} — منها ${shipped.length} موثّقة، و${undocumented.length} مشحونة من غير ترخيص موثّق، و${held.length} مش متشحنة.`,
  ''
)

const app = data.app_code ?? {}
if (app.licence) {
  push(
    '## كود التطبيق',
    '',
    `${data.project ?? 'Sabil'} — ${app.licence}، صاحب الحقوق ${app.holder ?? '—'}.`,
    app.note ? `\n${app.note}` : '',
    ''
  )
}

const renderComponent = (c) => {
  push(`### ${c.component ?? c.id}`, '')
  push(`- **الاستخدام:** ${c.used_for ?? '—'}`)
  push(`- **الترخيص:** ${c.licence ?? '—'}${c.licence_url ? ` — ${c.licence_url}` : ''}`)
  if (c.source_url) push(`- **المصدر:** ${c.source_url}`)
  push(`- **التوزيع في الديسكتوب:** ${distLabel(c.distribution?.desktop)}`)
  if (c.attribution_text_ar) push(`- **الإسناد (عربي):** ${c.attribution_text_ar}`)
  if (c.attribution_text_en) push(`- **Attribution:** ${c.attribution_text_en}`)
  if (c.change_notice) push(`- **التعديلات:** ${c.change_notice}`)
  if (c.verified?.evidence) push(`- **دليل التحقق:** ${c.verified.evidence}`)
  push('')
}

push('## مكوّنات موثّقة', '')
for (const c of shipped) renderComponent(c)

if (undocumented.length > 0) {
  push(
    '## مكوّنات مشحونة من غير ترخيص موثّق',
    '',
    'البنود دي بتتشحن مع التطبيق ومصدرها مش فيه ملف ترخيص. بنقول ده بالنص:',
    'مش مفتوحة، ومش مذكور لها ترخيص، ومحتاجة قرار صاحب المشروع قبل أي إصدار تجاري.',
    ''
  )
  for (const c of undocumented) {
    push(`### ${c.component ?? c.id}`, '')
    push(`- **الحالة:** ${c.verified?.status ?? 'غير موثّق'}`)
    if (c.verified?.missing) push(`- **الناقص:** ${c.verified.missing}`)
    if (c.licence) push(`- **الترخيص:** ${c.licence}`)
    if (c.source_url) push(`- **المصدر:** ${c.source_url}`)
    push(`- **التوزيع في الديسكتوب:** ${distLabel(c.distribution?.desktop)}`)
    push('')
  }
}

if (held.length > 0) {
  push(
    '## مكوّنات موقوفة — الترخيص غير موثّق',
    '',
    'البنود دي متشحنة أو متاحة في التطبيق من غير ترخيص موثّق. مش بنوصفها كمفتوحة،',
    'ومحتاجة قرار صاحب المشروع قبل أي إصدار تجاري.',
    ''
  )
  for (const c of held) {
    push(`### ${c.component ?? c.id}`, '')
    push(`- **الحالة:** ${c.verified?.status ?? 'غير موثّق'}`)
    if (c.verified?.missing) push(`- **الناقص:** ${c.verified.missing}`)
    if (c.licence) push(`- **الترخيص المعلن:** ${c.licence}`)
    if (c.source_url) push(`- **المصدر:** ${c.source_url}`)
    push('')
  }
}

const risks = data.open_risks ?? []
if (risks.length > 0) {
  push('## مخاطر مفتوحة', '')
  for (const risk of risks) push(`- ${risk}`)
  push('')
}

const fonts = forDesktop.filter((c) => /^font-/.test(String(c.id ?? '')))
if (fonts.length > 0) {
  push(
    '## ملفات رخصة الخطوط',
    '',
    'خطوط OFL بتتشحن مع نص الرخصة بتاعها جنبها في `src/renderer/src/assets/fonts/`:',
    ''
  )
  for (const f of fonts) push(`- ${f.component ?? f.id} — ${f.licence ?? '—'}`)
  push('')
}

writeFileSync(OUTPUT, lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n', 'utf8')
console.log(`NOTICE.md: ${forDesktop.length} مكوّن (${shipped.length} موثّق، ${held.length} موقوف)`)
