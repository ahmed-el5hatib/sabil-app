import { useEffect, useRef, useState } from 'react'
import { copyTextUniversal } from '../../../shared/companion'
import { toHijriDate } from '../../../shared/hijri'
import { dateKey } from '../../../shared/wird'
import { arabicError, toArabicDigits } from '../lib/format'
import { Num } from './Num'

export interface ShareCardPayload {
  kind: 'verse' | 'hadith' | 'dua' | 'dhikr' | 'name' | 'hamd'
  text: string
  reference?: string
  subtitle?: string
}

type CardThemeId = 'navy' | 'cream' | 'emerald' | 'parchment'
type CardFormat = 'square' | 'story'

const THEMES: Array<{
  id: CardThemeId
  label: string
  bgTop: string
  bgBot: string
  ink: string
  muted: string
  accent: string
  frame: string
}> = [
  {
    id: 'navy',
    label: 'كحلي وذهبي',
    bgTop: '#162442',
    bgBot: '#0B1326',
    ink: '#F7F1E5',
    muted: 'rgba(244, 237, 225, 0.72)',
    accent: '#D6B14A',
    frame: 'rgba(214, 177, 74, 0.45)'
  },
  {
    id: 'cream',
    label: 'ورق مصحف',
    bgTop: '#F7F0E3',
    bgBot: '#EADEC8',
    ink: '#16203A',
    muted: 'rgba(22, 32, 58, 0.68)',
    accent: '#9A7420',
    frame: 'rgba(154, 116, 32, 0.42)'
  },
  {
    id: 'emerald',
    label: 'زمردي أندلسي',
    bgTop: '#113A32',
    bgBot: '#081F1A',
    ink: '#F4F1E8',
    muted: 'rgba(244, 241, 232, 0.72)',
    accent: '#D8B454',
    frame: 'rgba(216, 180, 84, 0.42)'
  },
  {
    id: 'parchment',
    label: 'رقّ تراثي',
    bgTop: '#EFE4CE',
    bgBot: '#DFCEA9',
    ink: '#2B1F12',
    muted: 'rgba(43, 31, 18, 0.7)',
    accent: '#8C5B1A',
    frame: 'rgba(140, 91, 26, 0.42)'
  }
]

function wrapArabicLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.replace(/\r/g, '').split('\n')
  const lines: string[] = []
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean)
    if (words.length === 0) continue
    let current = words[0]
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate
      } else {
        lines.push(current)
        current = words[i]
      }
    }
    lines.push(current)
  }
  return lines
}

function drawCornerOrnament(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.strokeStyle = color
  ctx.lineWidth = 2.2
  // Classic 8-point Islamic geometric star (Rub el Hizb)
  ctx.strokeRect(-r / 2, -r / 2, r, r)
  ctx.rotate(Math.PI / 4)
  ctx.strokeRect(-r / 2, -r / 2, r, r)
  ctx.restore()
}

function kindHeader(kind: ShareCardPayload['kind']): string {
  if (kind === 'verse') return 'آيَةٌ كَرِيمَة'
  if (kind === 'hadith') return 'حديث شريف'
  if (kind === 'dua') return 'دعاء مأثور'
  if (kind === 'dhikr') return 'ذكر وطمأنينة'
  if (kind === 'name') return 'من أسماء الله الحسنى'
  return 'ذكر اليوم'
}

export default function ShareCard({
  payload,
  onClose,
  cityTimeZone
}: {
  payload?: ShareCardPayload | null
  onClose: () => void
  /** توقيت مدينة المستخدم: التاريخ المطبوع على البطاقة */
  cityTimeZone?: string
}): React.JSX.Element {
  const effective: ShareCardPayload = payload ?? {
    kind: 'hamd',
    text: 'الحمد لله',
    reference: toHijriDate(new Date(), cityTimeZone).formatted
  }

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [themeId, setThemeId] = useState<CardThemeId>('navy')
  const [format, setFormat] = useState<CardFormat>('square')
  const [showSubtitle, setShowSubtitle] = useState(Boolean(effective.subtitle))
  const [saved, setSaved] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState<'save' | 'share' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    const draw = (): void => {
      if (!alive) return
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (!canvas || !ctx) return

      const w = 1080
      const h = format === 'story' ? 1920 : 1080
      canvas.width = w
      canvas.height = h

      const palette = THEMES.find((t) => t.id === themeId) ?? THEMES[0]

      // Background radial/linear gradient
      const grad = ctx.createLinearGradient(0, 0, w * 0.35, h)
      grad.addColorStop(0, palette.bgTop)
      grad.addColorStop(1, palette.bgBot)
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)

      // Subtle center ambient glow
      const glow = ctx.createRadialGradient(w / 2, h * 0.46, 40, w / 2, h * 0.46, w * 0.58)
      glow.addColorStop(0, palette.id === 'cream' || palette.id === 'parchment' ? 'rgba(255,255,255,0.35)' : 'rgba(214,177,74,0.09)')
      glow.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, w, h)

      // Double ornamental frame
      const m1 = 44
      const m2 = 62
      ctx.strokeStyle = palette.frame
      ctx.lineWidth = 3
      ctx.strokeRect(m1, m1, w - m1 * 2, h - m1 * 2)
      ctx.lineWidth = 1.4
      ctx.strokeRect(m2, m2, w - m2 * 2, h - m2 * 2)

      // 4 Islamic geometric corner stars
      drawCornerOrnament(ctx, m2 + 24, m2 + 24, 24, palette.accent)
      drawCornerOrnament(ctx, w - m2 - 24, m2 + 24, 24, palette.accent)
      drawCornerOrnament(ctx, m2 + 24, h - m2 - 24, 24, palette.accent)
      drawCornerOrnament(ctx, w - m2 - 24, h - m2 - 24, 24, palette.accent)

      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.direction = 'rtl'

      // Top badge label
      const topY = format === 'story' ? 190 : 138
      ctx.font = '600 30px Cairo'
      ctx.fillStyle = palette.accent
      ctx.fillText(kindHeader(effective.kind), w / 2, topY)

      // Decorative divider under header
      ctx.strokeStyle = palette.frame
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(w / 2 - 110, topY + 34)
      ctx.lineTo(w / 2 + 110, topY + 34)
      ctx.stroke()

      // Main calligraphic text
      const mainText =
        effective.kind === 'verse'
          ? `﴿ ${effective.text.trim()} ﴾`
          : effective.text.trim()
      const isQuran = effective.kind === 'verse'
      const isDisplay = effective.kind === 'hamd' || effective.kind === 'name'
      const fontFamily = isQuran ? '"Amiri Quran"' : isDisplay ? '"Aref Ruqaa"' : 'Cairo'

      const contentTop = topY + 95
      const reserveBottom = showSubtitle && effective.subtitle ? 360 : 250
      const availHeight = h - contentTop - reserveBottom
      const maxWidth = w - 190

      let fontSize = isDisplay ? 176 : isQuran ? 58 : 48
      const minSize = isQuran ? 28 : 24
      let lines: string[] = []
      let lineHeight = 1.9

      while (fontSize >= minSize) {
        ctx.font = `${isDisplay ? '' : '600 '}${fontSize}px ${fontFamily}`
        lineHeight = isQuran ? fontSize * 2.05 : isDisplay ? fontSize * 1.45 : fontSize * 1.72
        lines = wrapArabicLines(ctx, mainText, maxWidth)
        if (lines.length * lineHeight <= availHeight) break
        fontSize -= 2
      }

      // Clamp if extremely long hadith
      const maxLines = Math.max(2, Math.floor(availHeight / lineHeight))
      if (lines.length > maxLines) {
        lines = lines.slice(0, maxLines)
        lines[lines.length - 1] = `${lines[lines.length - 1]}…`
      }

      const blockHeight = lines.length * lineHeight
      let y = contentTop + (availHeight - blockHeight) / 2 + lineHeight / 2

      ctx.fillStyle = isDisplay ? palette.accent : palette.ink
      for (const line of lines) {
        ctx.fillText(line, w / 2, y)
        y += lineHeight
      }

      // Optional subtitle (tafsir excerpt or name meaning)
      const refBaseY = h - (format === 'story' ? 235 : 175)
      if (showSubtitle && effective.subtitle) {
        ctx.font = '400 28px Cairo'
        ctx.fillStyle = palette.muted
        const subLines = wrapArabicLines(ctx, effective.subtitle.trim(), w - 220).slice(0, 3)
        if (subLines.length > 0) {
          let sy = refBaseY - subLines.length * 42 - 18
          for (const sl of subLines) {
            ctx.fillText(sl, w / 2, sy)
            sy += 42
          }
        }
      }

      // Reference line
      if (effective.reference) {
        ctx.font = '600 30px Cairo'
        ctx.fillStyle = palette.accent
        ctx.fillText(toArabicDigits(effective.reference), w / 2, refBaseY)
      }

      // Footer branding (سبيل + Hijri date)
      const footY = h - 104
      ctx.font = '400 38px "Aref Ruqaa"'
      ctx.fillStyle = palette.accent
      ctx.fillText('سبيل', w / 2, footY - 12)
      ctx.font = '400 22px Cairo'
      ctx.fillStyle = palette.muted
      ctx.fillText(toHijriDate(new Date(), cityTimeZone).shortFormatted, w / 2, footY + 30)
    }

    const loadAndDraw = async (): Promise<void> => {
      try {
        if (document.fonts) {
          await Promise.all([
            document.fonts.load('48px "Amiri Quran"').catch(() => undefined),
            document.fonts.load('48px "Aref Ruqaa"').catch(() => undefined),
            document.fonts.load('600 40px Cairo').catch(() => undefined),
            document.fonts.ready
          ])
        }
      } catch {
        // draw with loaded fonts
      }
      draw()
    }
    void loadAndDraw()
    return () => {
      alive = false
    }
  }, [effective.kind, effective.text, effective.reference, effective.subtitle, themeId, format, showSubtitle])

  const save = async (): Promise<void> => {
    const canvas = canvasRef.current
    if (!canvas) return
    setBusy('save')
    setError(null)
    setSaved(null)
    const stamp = dateKey(new Date(), cityTimeZone)
    const fileName = `sabil-${effective.kind}-${stamp}.png`
    try {
      const dataUrl = canvas.toDataURL('image/png')
      if (typeof window.sabil?.saveImage === 'function') {
        const result = await window.sabil.saveImage(dataUrl, fileName)
        if (result.ok) {
          setSaved(result.path ? `✓ اتحفظت الصورة في: ${result.path}` : '✓ اتحفظت الصورة بنجاح.')
        } else if (result.reason !== 'canceled') {
          setError(result.error || 'مقدرتش أحفظ الصورة.')
        }
        return
      }
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setSaved('✓ تم تجهيز الصورة للتحميل.')
    } catch (err) {
      setError(arabicError(String(err)))
    } finally {
      setBusy(null)
    }
  }

  const shareOrCopyImage = async (): Promise<void> => {
    const canvas = canvasRef.current
    if (!canvas) return
    setBusy('share')
    setError(null)
    setSaved(null)
    const stamp = dateKey(new Date(), cityTimeZone)
    const fileName = `sabil-${effective.kind}-${stamp}.png`
    try {
      const dataUrl = canvas.toDataURL('image/png')
      // 1. Native Android Share Sheet (WhatsApp, Telegram, Instagram, etc.)
      if (typeof window.sabil?.shareImage === 'function') {
        const result = await window.sabil.shareImage(dataUrl, fileName)
        if (result.ok) setSaved('✓ اتفتحت نافذة المشاركة.')
        else setError(result.error || 'مقدرتش أفتح نافذة المشاركة.')
        return
      }
      // 2. Desktop / Chromium Clipboard image copy (paste directly with Ctrl+V into WhatsApp/Telegram!)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (blob && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        setSaved('✓ اتنسخت الصورة — الصقها في أي محادثة مباشرة.')
        return
      }
      // 3. Web Share API fallback if available
      if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([blob], fileName, { type: 'image/png' })
        await navigator.share({ files: [file], title: 'بطاقة من سبيل' })
        setSaved('✓ تمت مشاركة البطاقة.')
        return
      }
      setError('اضغط «حفظ الصورة» لحفظ البطاقة على جهازك.')
    } catch (err) {
      setError(arabicError(String(err)))
    } finally {
      setBusy(null)
    }
  }

  const copyPlain = async (): Promise<void> => {
    const body =
      effective.kind === 'verse'
        ? `﴿ ${effective.text.trim()} ﴾${effective.reference ? `\n— ${effective.reference}` : ''}\n— سبيل`
        : `${effective.text.trim()}${effective.reference ? `\n— ${effective.reference}` : ''}\n— سبيل`
    const ok = await copyTextUniversal(body)
    if (ok) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal share share-studio" onClick={(event) => event.stopPropagation()}>
        <div className="series-sheet-head">
          <h2 className="display modal-title">صانع البطاقات</h2>
          <button type="button" className="ghost-button" onClick={onClose} aria-label="إغلاق">
            ✕
          </button>
        </div>

        <div className="share-controls">
          <div className="share-themes" role="group" aria-label="لون البطاقة">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`chip${themeId === t.id ? ' active' : ''}`}
                onClick={() => setThemeId(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="share-formats" role="group" aria-label="مقاس البطاقة">
            <button
              type="button"
              className={`chip${format === 'square' ? ' active' : ''}`}
              onClick={() => setFormat('square')}
            >
              مربع <Num>١:١</Num>
            </button>
            <button
              type="button"
              className={`chip${format === 'story' ? ' active' : ''}`}
              onClick={() => setFormat('story')}
            >
              ستوري <Num>٩:١٦</Num>
            </button>
            {effective.subtitle ? (
              <button
                type="button"
                className={`chip${showSubtitle ? ' active' : ''}`}
                onClick={() => setShowSubtitle((v) => !v)}
              >
                {showSubtitle ? '✓ مع الشرح' : 'إضافة الشرح'}
              </button>
            ) : null}
          </div>
        </div>

        <div className={`share-preview-wrap${format === 'story' ? ' story' : ''}`}>
          <canvas ref={canvasRef} className="share-canvas" />
        </div>

        {saved ? <p className="muted small share-saved">{saved}</p> : null}
        {error ? <p className="notice error">{error}</p> : null}

        <div className="modal-actions share-actions">
          <button type="button" className="primary" disabled={busy !== null} onClick={() => void save()}>
            {busy === 'save' ? 'بيحفظ…' : typeof window.sabil?.shareImage === 'function' ? 'حفظ في المعرض' : 'حفظ الصورة'}
          </button>
          <button type="button" className="ghost-button" disabled={busy !== null} onClick={() => void shareOrCopyImage()}>
            {busy === 'share'
              ? 'بيجهّز…'
              : typeof window.sabil?.shareImage === 'function'
                ? 'مشاركة الصورة'
                : 'نسخ الصورة'}
          </button>
          <button type="button" className="ghost-button" onClick={() => void copyPlain()}>
            {copied ? '✓ اتنسخ النص' : 'نسخ النص'}
          </button>
        </div>
      </div>
    </div>
  )
}
