import { useEffect, useState } from 'react'
import type { DuaCategory } from '../../../shared/types'
import { count } from '../lib/format'
import { Num } from './Num'

export default function Duas({
  categories,
  initialCategory
}: {
  categories: DuaCategory[]
  initialCategory?: string | null
}): React.JSX.Element {
  const [active, setActive] = useState(initialCategory || categories[0]?.id || '')

  useEffect(() => {
    if (initialCategory && categories.some((entry) => entry.id === initialCategory)) {
      setActive(initialCategory)
    }
  }, [initialCategory, categories])

  const current = categories.find((entry) => entry.id === active) ?? categories[0]

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">دعاء بالموقف</h1>
          <p className="muted">اختار اللي انت فيه، والدعاء يطلع لك.</p>
        </div>
      </header>

      <div className="chips">
        {categories.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={`chip${current?.id === entry.id ? ' active' : ''}`}
            onClick={() => setActive(entry.id)}
          >
            {entry.title}
          </button>
        ))}
      </div>

      <ul className="dua-list">
        {(current?.items ?? []).map((item, index) => (
          <li key={`${current?.id}-${index}`} className="card">
            <p className="card-body">{item.text}</p>
            <div className="card-foot">
              <span className="ref">{item.ref}</span>
              {item.repeat && item.repeat > 1 ? (
                <span className="badge">
                  <Num>{count(item.repeat, true)}</Num> مرة
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
