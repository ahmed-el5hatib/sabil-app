import { useEffect, useState } from 'react'

/**
 * قارئ الشاشة: منطقة حية واحدة لكل شاشة.
 *
 * التنقل بين التبويبات وحالة المشغّل كانت صامتة تمامًا لقارئ الشاشة. النداء
 * هنا بيوصل لـdiv مخفي بـaria-live="polite"، فبيتقرا من غير ما يقطع اللي
 * المستخدم بيعمله.
 */
type Listener = (message: string) => void

const listeners = new Set<Listener>()
let last = ''

export function announce(message: string): void {
  const text = String(message ?? '').trim()
  if (!text || text === last) return
  last = text
  for (const listener of listeners) listener(text)
}

export default function LiveRegion(): React.JSX.Element {
  const [message, setMessage] = useState('')

  useEffect(() => {
    const listener: Listener = (text) => setMessage(text)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])

  return (
    <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-testid="live-region">
      {message}
    </div>
  )
}
