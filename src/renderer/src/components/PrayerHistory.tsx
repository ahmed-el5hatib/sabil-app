import { useMemo, useState } from 'react'
import {
  buildHistory,
  historyDaysLabel,
  historyPeriodLabel,
  summariseHistory,
  type HistoryDay
} from '../../../shared/history'
import type { ActivityStore } from '../../../shared/stats'
import { FARD_PRAYERS, type PrayerStatus, type WorshipStore } from '../../../shared/worship'
import { countPhrase, MINUTE_FORMS, PAGE_FORMS } from '../../../shared/numerals'
import { cityWallDate } from '../../../shared/prayer'
import { countSentence, toArabicDigits } from '../lib/format'
import { Num } from './Num'

const STATUS_LABEL: Record<PrayerStatus, string> = {
  none: 'مش مسجّلة',
  jamaah: 'جماعة',
  ontime: 'في وقتها',
  late: 'متأخرة',
  missed: 'فايتة'
}

const DAY_FORMS = { one: 'يوم واحد', two: 'يومين', few: 'أيام', many: 'يومًا', masculine: true }

const PERIODS: Array<{ id: number; label: string }> = [
  { id: 7, label: countPhrase(7, DAY_FORMS) },
  { id: 30, label: countPhrase(30, DAY_FORMS) },
  { id: 90, label: countPhrase(90, DAY_FORMS) },
  { id: 0, label: 'الكل' }
]

interface Props {
  worship: WorshipStore
  activity: ActivityStore
  wirdDays: Record<string, string[]>
  /** توقيت مدينة المستخدم: نافذة السجل بتبدأ من يوم المدينة مش يوم الجهاز */
  cityTimeZone?: string
}

export default function PrayerHistory({ worship, activity, wirdDays, cityTimeZone }: Props): React.JSX.Element {
  const [period, setPeriod] = useState<number>(30)

  const days = useMemo(
    () => buildHistory(worship, activity, wirdDays, cityWallDate(new Date(), cityTimeZone), period),
    [worship, activity, wirdDays, period, cityTimeZone]
  )
  const summary = useMemo(() => summariseHistory(days, worship.qadaQueue.length), [days, worship.qadaQueue.length])

  return (
    <>
      <article className="card history-summary">
        <div className="insights-head">
          <div>
            <span className="ibadah-badge">سجل العبادة</span>
            <h2 className="card-title" style={{ margin: '2px 0 0' }}>
              {summary.recordedDays > 0
                ? `${historyDaysLabel(summary.recordedDays)} · ${historyPeriodLabel(period)}`
                : 'لسه مفيش سجل'}
            </h2>
          </div>
          <div className="chips">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`chip${period === p.id ? ' active' : ''}`}
                onClick={() => setPeriod(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {summary.recordedDays === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>
            أول ما تسجّل صلاة أو تسبيح أو ورد، اليوم هيظهر هنا. مفيش أيام بأصفار — السجل بيبدأ من أول يوم
            استخدمت فيه التطبيق.
          </p>
        ) : (
          <>
            <div className="insights-kpis">
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{percentLabelText(summary.onTimeRate)}</Num>
                </strong>
                <span className="muted small">في وقتها أو جماعة</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(summary.fardDone)}</Num> من <Num>{toArabicDigits(summary.fardMarked)}</Num>
                </strong>
                <span className="muted small">فرائض مؤدّاة من المسجّل</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(summary.jamaah)}</Num>
                </strong>
                <span className="muted small">جماعة</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(summary.missed)}</Num>
                </strong>
                <span className="muted small">فايتة</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(summary.qadaPending)}</Num>
                </strong>
                <span className="muted small">قضاء متبقّي</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(summary.pages)}</Num>
                </strong>
                <span className="muted small">صفحة مصحف</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(summary.wirdFullDays)}</Num>
                </strong>
                <span className="muted small">يوم ورد كامل</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(summary.fastedDays)}</Num>
                </strong>
                <span className="muted small">يوم صيام</span>
              </div>
            </div>
            <p className="muted small" style={{ margin: 0 }}>
              الفرائض في الإحصاء لوحدها. السنن (<Num>{toArabicDigits(summary.sunnah)}</Num>) والأذكار
              (<Num>{toArabicDigits(summary.adhkar)}</Num>) والتسبيح (<Num>{toArabicDigits(summary.tasbih)}</Num>) متسجّلين
              تحت كل يوم، ومش داخلين في نسبة الفرائض.
            </p>
          </>
        )}
      </article>

      {days.length > 0 ? (
        <div className="history-list">
          {days.map((day) => (
            <HistoryRow key={day.dateKey} day={day} />
          ))}
        </div>
      ) : null}
    </>
  )
}

function percentLabelText(percent: number): string {
  return `${toArabicDigits(percent)}٪`
}

function HistoryRow({ day }: { day: HistoryDay }): React.JSX.Element {
  return (
    <article className="card history-row">
      <div className="history-row-head">
        <div>
          <strong className="history-date">{day.weekday} · {day.gregorianLabel}</strong>
          <span className="muted small history-hijri">· {day.hijriLabel}</span>
        </div>
        <span className="history-count muted small">
          {day.fardDone > 0 ? `${toArabicDigits(day.fardDone)} من ٥` : 'مفيش فرائض مسجّلة'}
        </span>
      </div>

      <div className="history-fard">
        {FARD_PRAYERS.map((prayer) => {
          const status = day.fard[prayer.key]
          return (
            <span key={prayer.key} className={`history-prayer is-${status}`} title={`${prayer.name}: ${STATUS_LABEL[status]}`}>
              <i aria-hidden="true" />
              {prayer.name}
            </span>
          )
        })}
      </div>

      <div className="history-chips">
        {day.sunnah > 0 ? <span className="history-chip">سنة: <Num>{toArabicDigits(day.sunnah)}</Num></span> : null}
        {day.fasted ? <span className="history-chip">صيام</span> : null}
        {day.wirdDone > 0 ? (
          <span className="history-chip">
            ورد <Num>{toArabicDigits(day.wirdDone)}</Num> من <Num>٣</Num>
          </span>
        ) : null}
        {day.pages > 0 ? (
          <span className="history-chip">مصحف: {countPhrase(day.pages, PAGE_FORMS)}</span>
        ) : null}
        {day.adhkar > 0 ? <span className="history-chip">أذكار: <Num>{toArabicDigits(day.adhkar)}</Num></span> : null}
        {day.tasbih > 0 ? <span className="history-chip">تسبيح: <Num>{toArabicDigits(day.tasbih)}</Num></span> : null}
        {day.listenMinutes > 0 ? (
          <span className="history-chip">سماع: {countPhrase(day.listenMinutes, MINUTE_FORMS)}</span>
        ) : null}
      </div>
    </article>
  )
}
