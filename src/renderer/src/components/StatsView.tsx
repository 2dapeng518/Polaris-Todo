import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useTaskStore } from '../stores/useTaskStore'
import { useLocale, useT } from '../stores/useLocaleStore'
import { deriveStats, todayDayKey, type StatsRange } from '../lib/stats'
import { EmptyState } from './EmptyState'
import { ChevronRight, Info } from './Icon'

const RANGES: StatsRange[] = [7, 30]

type KpiCardProps = {
  stat: string
  label: string
  value: string | number
  hint: string
  /** 有可看的任务时整张卡是按钮，点了跳到「已完成」；没有就是普通卡片。 */
  onOpen?: () => void
  openHint?: string
}

function KpiCard({ stat, label, value, hint, onOpen, openHint }: KpiCardProps) {
  const body = (
    <>
      <span className="stats-kpi-label">
        <span>{label}</span>
        {onOpen && <ChevronRight size={12} className="stats-kpi-chevron" aria-hidden="true" />}
      </span>
      <strong className="stats-kpi-value">{value}</strong>
      <span className="stats-kpi-hint">{hint}</span>
    </>
  )
  if (!onOpen) {
    return (
      <div className="stats-kpi" data-stat={stat}>
        {body}
      </div>
    )
  }
  return (
    <button
      type="button"
      className="stats-kpi is-link"
      data-stat={stat}
      title={openHint}
      onClick={onOpen}
    >
      {body}
    </button>
  )
}

// 统计页的每个数字背后都是一批任务：卡片、趋势图的每一天、项目分布的每一行
// 都能点进「已完成」并带上筛选，口径见 lib/stats.ts 的 matchesCompletedDrill。
export function StatsView() {
  const t = useT()
  const locale = useLocale()
  const tasks = useTaskStore((state) => state.tasks)
  const projects = useTaskStore((state) => state.projects)
  const openCompleted = useTaskStore((state) => state.openCompleted)
  const setView = useTaskStore((state) => state.setView)
  const [range, setRange] = useState<StatsRange>(7)
  // 统计页可能长时间开着：跨过午夜后「今日」不能还是昨天。
  const [now, setNow] = useState(() => new Date())
  // 趋势图里指针或焦点所在的那一天：只用来高亮 30 天折线上的点。
  const [activeDay, setActiveDay] = useState<number | null>(null)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const stats = useMemo(
    () => deriveStats(tasks, projects, now, range, locale),
    [tasks, projects, now, range, locale]
  )

  if (stats.totalDone === 0) return <EmptyState view="stats" />

  const rateText =
    stats.onTimeRate === null ? '—' : `${Math.round(stats.onTimeRate * 100)}%`
  // 柱高/折线纵坐标都按当前区间的最大值归一；全为 0 时除数兜底为 1。
  const axisMax = Math.max(1, ...stats.trend.map((day) => day.count))
  const axisTicks = axisMax >= 3 ? [axisMax, Math.ceil(axisMax / 2), 0] : [axisMax, 0]
  const isLine = range === 30
  // 30 天用折线/面积：柱状在 30 根时更像条形码，趋势精度也差。x 从 0 到 100
  // 映射到绘图区百分比，点和 SVG path 共用同一组坐标。
  const linePoints = stats.trend.map((day, index) => {
    const x = stats.trend.length === 1 ? 50 : (index / (stats.trend.length - 1)) * 100
    const y = 100 - (day.count / axisMax) * 100
    return { x, y, day }
  })
  const linePath = linePoints
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)},${point.y.toFixed(2)}`)
    .join(' ')
  const areaPath = `M 0,100 L ${linePoints
    .map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`)
    .join(' L ')} L 100,100 Z`
  const peak = linePoints.reduce(
    (best, point) => (point.day.count > best.day.count ? point : best),
    linePoints[0]
  )

  return (
    <div className="stats-view">
      <div className="stats-kpis" role="group" aria-label={t('stats.kpis')}>
        <KpiCard
          stat="today"
          label={t('stats.today')}
          value={stats.todayDone}
          hint={t('stats.todayHint')}
          openHint={t('stats.drillHintToday')}
          onOpen={
            stats.todayDone > 0
              ? () => openCompleted({ kind: 'day', day: todayDayKey(now) })
              : undefined
          }
        />
        <KpiCard
          stat="week"
          label={t('stats.week')}
          value={stats.weekDone}
          hint={t('stats.weekHint')}
          openHint={t('stats.drillHintWeek')}
          onOpen={stats.weekDone > 0 ? () => openCompleted({ kind: 'week' }) : undefined}
        />
        <KpiCard
          stat="total"
          label={t('stats.total')}
          value={stats.totalDone}
          hint={
            stats.untimed > 0
              ? t('stats.untimedHint', { count: stats.untimed })
              : t('stats.allTimed')
          }
          openHint={t('stats.drillHintTotal')}
          onOpen={() => setView('completed')}
        />
        {/* 按时完成率没有对应的筛选，跳过去数字对不上：保持普通卡片。 */}
        <KpiCard
          stat="ontime"
          label={t('stats.onTime')}
          value={rateText}
          hint={
            stats.dueCount === 0
              ? t('stats.noDue')
              : t('stats.onTimeHint', { done: stats.onTimeCount, due: stats.dueCount })
          }
        />
      </div>

      <section className="stats-panel" aria-labelledby="stats-trend-heading">
        <div className="stats-panel-head">
          <div className="section-label" id="stats-trend-heading">
            <span>{t('stats.trend')}</span>
            <span className="section-count">{stats.trendTotal}</span>
          </div>
          <div className="stats-range" role="group" aria-label={t('stats.range')}>
            {RANGES.map((value) => (
              <button
                key={value}
                type="button"
                className={range === value ? 'active' : ''}
                aria-pressed={range === value}
                onClick={() => {
                  setRange(value)
                  setActiveDay(null)
                }}
              >
                {t('stats.rangeDays', { days: value })}
              </button>
            ))}
          </div>
        </div>

        <div className="stats-chart-row">
          <div className="stats-y-axis" aria-hidden="true">
            {axisTicks.map((tick) => (
              <span key={tick}>{tick}</span>
            ))}
          </div>

          <div className="stats-plot">
            <div
              className="stats-chart"
              data-range={range}
              role="group"
              aria-label={t('stats.trendAria', { days: range, total: stats.trendTotal })}
            >
              <div className="stats-grid" aria-hidden="true">
                {axisTicks.map((tick) => (
                  <span key={tick} />
                ))}
              </div>

              {isLine ? (
                <div className="stats-line" aria-hidden="true">
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                    <path className="stats-line-area" d={areaPath} />
                    <path className="stats-line-path" d={linePath} />
                  </svg>
                  {linePoints.map((point, index) => (
                    <span
                      key={point.day.key}
                      className={`stats-line-dot${point.day.count === 0 ? ' is-zero' : ''}${
                        activeDay === index ? ' is-active' : ''
                      }`}
                      style={{
                        left: `${point.x}%`,
                        bottom: `${(point.day.count / axisMax) * 100}%`
                      }}
                    />
                  ))}
                  {peak.day.count > 0 && (
                    <span
                      className="stats-line-peak"
                      style={{
                        left: `${peak.x}%`,
                        bottom: `calc(${(peak.day.count / axisMax) * 100}% + 5px)`,
                        transform:
                          peak.x > 85
                            ? 'translateX(-100%)'
                            : peak.x < 15
                              ? 'translateX(0)'
                              : 'translateX(-50%)'
                      }}
                    >
                      {peak.day.count}
                    </span>
                  )}
                </div>
              ) : (
                <div className="stats-bars" aria-hidden="true">
                  {stats.trend.map((day, index) => {
                    const percent = (day.count / axisMax) * 100
                    return (
                      <div className="stats-bar-col" key={day.key}>
                        {day.count > 0 && (
                          <span
                            className="stats-bar-value"
                            style={{ bottom: `calc(${percent}% + 4px)` }}
                          >
                            {day.count}
                          </span>
                        )}
                        <div
                          className={`stats-bar${day.count === 0 ? ' is-zero' : ''}`}
                          data-count={day.count}
                          style={
                            {
                              height: day.count === 0 ? '3px' : `${percent}%`,
                              '--bar-i': index
                            } as CSSProperties
                          }
                        />
                      </div>
                    )
                  })}
                </div>
              )}

              {/* 透明的按日点击层：盖在柱子和折线上面，每一天一整列都是点击范围。
                  没有完成记录的日子不可点——跳过去也是空的。 */}
              <div className="stats-hits">
                {stats.trend.map((day, index) => (
                  <button
                    key={day.key}
                    type="button"
                    className="stats-hit"
                    style={{
                      left: `${(index / stats.trend.length) * 100}%`,
                      width: `${100 / stats.trend.length}%`
                    }}
                    disabled={day.count === 0}
                    title={t('stats.barTitle', { label: day.label, count: day.count })}
                    aria-label={t('stats.drillHintDay', { date: day.label })}
                    onMouseEnter={() => setActiveDay(index)}
                    onMouseLeave={() => setActiveDay(null)}
                    onFocus={() => setActiveDay(index)}
                    onBlur={() => setActiveDay(null)}
                    onClick={() => openCompleted({ kind: 'day', day: day.key })}
                  />
                ))}
              </div>

              {stats.trendTotal === 0 && (
                <div className="stats-zero">
                  <p>{t('stats.zeroRange', { days: range })}</p>
                  {range === 7 && (
                    <button type="button" className="stats-zero-action" onClick={() => setRange(30)}>
                      {t('stats.tryThirty')}
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="stats-chart-axis" data-range={range} aria-hidden="true">
              {stats.trend.map((day, index) => (
                <span
                  key={day.key}
                  className={
                    range === 30 && index % 5 === 0 && index % 10 !== 0 && index !== stats.trend.length - 1
                      ? 'is-minor'
                      : undefined
                  }
                >
                  {range === 7 || index % 5 === 0 || index === stats.trend.length - 1
                    ? day.label
                    : ''}
                </span>
              ))}
            </div>
          </div>
        </div>

        <details className="stats-data">
          <summary>{t('stats.viewData')}</summary>
          <div
            className="stats-table-wrap"
            role="region"
            tabIndex={0}
            aria-label={t('stats.dataCaption')}
          >
            <table className="stats-table">
              <caption className="sr-only">{t('stats.dataCaption')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('stats.date')}</th>
                  <th scope="col">{t('stats.completed')}</th>
                </tr>
              </thead>
              <tbody>
                {stats.trend.map((day) => (
                  <tr key={day.key}>
                    <td>{day.label}</td>
                    <td>{day.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>

        {stats.untimed > 0 && (
          <p className="stats-note">
            <Info size={13} aria-hidden="true" />
            <span>{t('stats.note', { count: stats.untimed })}</span>
          </p>
        )}
      </section>

      <section className="stats-panel" aria-labelledby="stats-dist-heading">
        <div className="stats-panel-head">
          <div className="section-label" id="stats-dist-heading">
            <span>{t('stats.distribution')}</span>
            <span className="section-count">{stats.totalDone}</span>
          </div>
        </div>

        <div className="stats-dist">
          {stats.distribution.map((slice) => {
            const percent = Math.round((slice.count / stats.totalDone) * 100)
            return (
              <button
                type="button"
                className="stats-dist-row is-link"
                key={slice.id ?? 'none'}
                data-dist={slice.id ?? 'none'}
                data-count={slice.count}
                title={t('stats.drillHintProject', { name: slice.name })}
                onClick={() => openCompleted({ kind: 'project', projectId: slice.id })}
              >
                <span className="stats-dist-name">
                  <span
                    className={`stats-dist-dot${slice.color ? '' : ' is-muted'}`}
                    style={slice.color ? { background: slice.color } : undefined}
                    aria-hidden="true"
                  />
                  <span>{slice.name}</span>
                </span>
                <span className="stats-dist-track" aria-hidden="true">
                  <span
                    className="stats-dist-fill"
                    style={{
                      width: `${percent}%`,
                      background: slice.color ?? 'var(--text-tertiary)'
                    }}
                  />
                </span>
                <span className="stats-dist-count">
                  {slice.count} · {percent}%
                </span>
                <ChevronRight size={12} className="stats-dist-chevron" aria-hidden="true" />
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
