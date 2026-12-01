import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useTaskStore } from '../stores/useTaskStore'
import { useLocale, useT } from '../stores/useLocaleStore'
import { deriveStats, type StatsRange } from '../lib/stats'
import { EmptyState } from './EmptyState'
import { Info } from './Icon'

const RANGES: StatsRange[] = [7, 30]

export function StatsView() {
  const t = useT()
  const locale = useLocale()
  const tasks = useTaskStore((state) => state.tasks)
  const projects = useTaskStore((state) => state.projects)
  const [range, setRange] = useState<StatsRange>(7)
  // 统计页可能长时间开着：跨过午夜后「今日」不能还是昨天。
  const [now, setNow] = useState(() => new Date())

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
        <div className="stats-kpi" data-stat="today">
          <span className="stats-kpi-label">{t('stats.today')}</span>
          <strong className="stats-kpi-value">{stats.todayDone}</strong>
          <span className="stats-kpi-hint">{t('stats.todayHint')}</span>
        </div>
        <div className="stats-kpi" data-stat="week">
          <span className="stats-kpi-label">{t('stats.week')}</span>
          <strong className="stats-kpi-value">{stats.weekDone}</strong>
          <span className="stats-kpi-hint">{t('stats.weekHint')}</span>
        </div>
        <div className="stats-kpi" data-stat="total">
          <span className="stats-kpi-label">{t('stats.total')}</span>
          <strong className="stats-kpi-value">{stats.totalDone}</strong>
          <span className="stats-kpi-hint">
            {stats.untimed > 0
              ? t('stats.untimedHint', { count: stats.untimed })
              : t('stats.allTimed')}
          </span>
        </div>
        <div className="stats-kpi" data-stat="ontime">
          <span className="stats-kpi-label">{t('stats.onTime')}</span>
          <strong className="stats-kpi-value">{rateText}</strong>
          <span className="stats-kpi-hint">
            {stats.dueCount === 0
              ? t('stats.noDue')
              : t('stats.onTimeHint', { done: stats.onTimeCount, due: stats.dueCount })}
          </span>
        </div>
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
                onClick={() => setRange(value)}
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
                  {linePoints.map((point) => (
                    <span
                      key={point.day.key}
                      className={`stats-line-dot${point.day.count === 0 ? ' is-zero' : ''}`}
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
                      <div
                        className="stats-bar-col"
                        key={day.key}
                        title={t('stats.barTitle', { label: day.label, count: day.count })}
                      >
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
              <div
                className="stats-dist-row"
                key={slice.id ?? 'none'}
                data-dist={slice.id ?? 'none'}
                data-count={slice.count}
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
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}