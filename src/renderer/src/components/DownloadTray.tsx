import { useState } from 'react'
import type { DownloadJob } from '../../../shared/types'
import { arabicError, humanBytes, humanDuration, humanSpeed, percentLabel, toArabicDigits } from '../lib/format'
import { Num } from './Num'

export default function DownloadTray({
  jobs,
  onPlayJob
}: {
  jobs: DownloadJob[]
  onPlayJob: (job: DownloadJob) => void
}): React.JSX.Element | null {
  const [open, setOpen] = useState(true)
  if (jobs.length === 0) return null

  const active = jobs.filter((job) => job.status === 'running' || job.status === 'queued').length
  const latest = jobs.find((job) => job.status === 'running') ?? jobs[0]

  return (
    <div className={`tray${open ? ' open' : ''}`}>
      <button type="button" className="tray-head" onClick={() => setOpen((value) => !value)}>
        <span>
          {active > 0 ? (
            <>
              بينزّل (<Num>{toArabicDigits(active)}</Num>)
            </>
          ) : (
            'التنزيلات'
          )}{' '}
          — {latest.title}
        </span>
        <span className="muted small">{open ? 'إخفاء' : 'إظهار'}</span>
      </button>

      {open ? (
        <ul className="tray-list">
          {jobs.map((job) => {
            const percent = job.total ? Math.min(100, Math.round((job.downloaded / job.total) * 100)) : null
            return (
              <li key={job.id} className={`job ${job.status}`}>
                <div className="job-main">
                  <span className="job-title">{job.title}</span>
                  <span className="muted small">
                    {job.status === 'running' ? (
                      <>
                        {percent !== null ? (
                          <>
                            <Num>{percentLabel(percent)}</Num> ·{' '}
                          </>
                        ) : null}
                        <Num>{humanBytes(job.downloaded)}</Num>
                        {job.total ? (
                          <>
                            {' من '}
                            <Num>{humanBytes(job.total)}</Num>
                          </>
                        ) : null}
                        {job.speed ? (
                          <>
                            {' · '}
                            <Num>{humanSpeed(job.speed)}</Num>
                          </>
                        ) : null}
                        {job.etaSeconds ? (
                          <>
                            {' · باقي '}
                            <Num>{humanDuration(job.etaSeconds)}</Num>
                          </>
                        ) : null}
                      </>
                    ) : job.status === 'queued' ? (
                      'في الطابور'
                    ) : job.status === 'done' ? (
                      <>
                        خلص{job.total ? <> · <Num>{humanBytes(job.total)}</Num></> : null}
                      </>
                    ) : job.status === 'stopped' ? (
                      'اتوقف'
                    ) : (
                      'فشل'
                    )}
                  </span>
                  {job.error ? <span className="muted small error-text">{arabicError(job.error)}</span> : null}
                  {/* «شيل من القائمة» مش بيمسح الملف — الملف اللي المستخدم طلبه ملكه. */}
                  {job.status === 'done' ? (
                    <span className="muted small">الملف فضل في مجلد التنزيلات.</span>
                  ) : null}
                </div>

                {job.status === 'running' || job.status === 'queued' ? (
                  <div className="bar">
                    <div className="bar-fill" style={{ width: `${percent ?? 8}%` }} />
                  </div>
                ) : null}

                <div className="job-actions">
                  {job.status === 'done' ? (
                    <>
                      <button type="button" className="link" onClick={() => onPlayJob(job)}>
                        شغّل
                      </button>
                      <button type="button" className="link" onClick={() => void window.sabil.reveal(job.id)}>
                        المجلد
                      </button>
                    </>
                  ) : null}
                  {job.status === 'failed' || job.status === 'stopped' ? (
                    <button type="button" className="link" onClick={() => void window.sabil.retryDownload(job.id)}>
                      جرّب تاني
                    </button>
                  ) : null}
                  {job.status === 'running' || job.status === 'queued' ? (
                    <button type="button" className="link" onClick={() => void window.sabil.stopDownload(job.id)}>
                      وقف
                    </button>
                  ) : (
                    <button type="button" className="link" onClick={() => void window.sabil.removeDownload(job.id)}>
                      شيل من القائمة
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
