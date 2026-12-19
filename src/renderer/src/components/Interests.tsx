import { useMemo, useState } from 'react'
import type { Channel } from '../../../shared/types'

const TOPICS = ['تفسير', 'تجويد', 'سيرة', 'تدبر', 'بودكاست', 'تلاوة', 'دروس عامة']

interface Props {
  channels: Channel[]
  interests: string[]
  preferred: string[]
  onSave: (next: { interests: string[]; preferredChannels: string[] }) => void
  compact?: boolean
}

/**
 * What he cares about, asked once and editable forever.
 *
 * The answer is only ever stored on this machine, and it is the only thing the
 * recommendations use beyond what he actually opened.
 */
export default function Interests({ channels, interests, preferred, onSave, compact }: Props): React.JSX.Element {
  const [topics, setTopics] = useState<string[]>(interests)
  const [chosen, setChosen] = useState<string[]>(preferred)
  const teaching = useMemo(() => channels.filter((entry) => (entry.kind ?? 'lesson') === 'lesson'), [channels])

  const toggle = (list: string[], value: string): string[] =>
    list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value]

  return (
    <div className={`interests${compact ? ' compact' : ''}`}>
      <h2 className="card-title">إيه اللي يهمك؟</h2>
      <p className="muted small">اختار مواضيع، والشيوخ اللي بتحبهم. تقدر تغيّرها في أي وقت من الإعدادات.</p>
      <div className="chips">
        {TOPICS.map((topic) => (
          <button
            key={topic}
            type="button"
            className={`chip${topics.includes(topic) ? ' active' : ''}`}
            onClick={() => setTopics(toggle(topics, topic))}
          >
            {topic}
          </button>
        ))}
      </div>
      <p className="muted small">ومن الشيوخ:</p>
      <div className="chips">
        {teaching.map((channel) => (
          <button
            key={channel.id}
            type="button"
            className={`chip${chosen.includes(channel.id) ? ' active' : ''}`}
            onClick={() => setChosen(toggle(chosen, channel.id))}
          >
            {channel.name}
          </button>
        ))}
      </div>
      <div className="interests-actions">
        <button
          type="button"
          className="primary small"
          onClick={() => onSave({ interests: topics, preferredChannels: chosen })}
        >
          احفظ
        </button>
        <span className="muted small">كل حاجة على جهازك: مفيش حساب، ولا سيرفر، ولا إرسال لأي حاجة.</span>
      </div>
    </div>
  )
}
