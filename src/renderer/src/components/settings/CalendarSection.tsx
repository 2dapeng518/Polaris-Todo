import { useEffect, useState } from 'react'
import type { CalendarSource } from '@shared/types'
import { formatCompletedAt } from '../../lib/dates'
import { useLocale, useT } from '../../stores/useLocaleStore'
import { RefreshCw, Trash2 } from '../Icon'
import { ConfirmDialog } from '../ConfirmDialog'
import { SettingsRow, Switch } from './SettingsRow'

// 设置 →「日历」：订阅源管理（URL 订阅 + 本地 .ics）。订阅事件只读叠加在
// 日历视图里，不进任务列表。只有启用的 URL 源会联网，删除源即清缓存。
const DEFAULT_COLORS = ['#5EEAD4', '#60A5FA', '#FBBF24', '#F472B6', '#A78BFA', '#34D399']
const REFRESH_OPTIONS = [0, 6, 12, 24] as const

function deriveName(url: string): string {
  try {
    const parsed = new URL(url.replace(/^webcal:\/\//i, 'https://'))
    return parsed.hostname.slice(0, 80) || '日历订阅'
  } catch {
    return '日历订阅'
  }
}

export function CalendarSection() {
  const t = useT()
  const locale = useLocale()
  const [sources, setSources] = useState<CalendarSource[]>([])
  const [eventCounts, setEventCounts] = useState<Record<string, number>>({})
  const [eventRanges, setEventRanges] = useState<Record<string, { from: string; to: string }>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [refreshHours, setRefreshHours] = useState<number>(24)
  const [removeTarget, setRemoveTarget] = useState<CalendarSource | null>(null)

  const load = async (): Promise<void> => {
    try {
      const [nextSources, events] = await Promise.all([
        window.polaris.calendar.listSources(),
        window.polaris.calendar.listEvents()
      ])
      const counts: Record<string, number> = {}
      const ranges: Record<string, { from: string; to: string }> = {}
      for (const event of events) {
        counts[event.sourceId] = (counts[event.sourceId] ?? 0) + 1
        if (!event.startAt) continue
        const range = ranges[event.sourceId]
        if (!range) ranges[event.sourceId] = { from: event.startAt, to: event.startAt }
        else range.to = event.startAt
      }
      setSources(nextSources)
      setEventCounts(counts)
      setEventRanges(ranges)
    } catch (loadError) {
      setError(String(loadError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const refreshHoursLabel = (hours: number): string =>
    hours === 0
      ? t('settings.calendarRefreshManual')
      : hours === 6
        ? t('settings.calendarRefresh6')
        : hours === 12
          ? t('settings.calendarRefresh12')
          : t('settings.calendarRefresh24')

  const addSource = async (): Promise<void> => {
    const trimmed = url.trim()
    if (!trimmed || busy) return
    setBusy('add')
    setError(null)
    setFeedback(null)
    try {
      const created = await window.polaris.calendar.addSource({
        name: name.trim() || deriveName(trimmed),
        kind: 'url',
        url: trimmed,
        color: DEFAULT_COLORS[sources.length % DEFAULT_COLORS.length],
        refreshHours
      })
      setUrl('')
      setName('')
      // 添加后立即拉一次：成功/失败都回写到列表状态，用户不用再点刷新。
      const pulled = await window.polaris.calendar.refreshSource(created.id)
      await load()
      if (pulled.lastError) {
        setError(t('settings.calendarFailed', { error: pulled.lastError }))
      } else {
        setFeedback(t('settings.calendarChecked', { time: formatChecked(pulled.lastCheckedAt) }))
      }
    } catch (addError) {
      setError(t('settings.calendarAddFailed', { error: String(addError) }))
    } finally {
      setBusy(null)
    }
  }

  const importFile = async (): Promise<void> => {
    if (busy) return
    setBusy('import')
    setError(null)
    setFeedback(null)
    try {
      const result = await window.polaris.calendar.importFile()
      if (!result.source) return
      await load()
      setFeedback(
        result.imported > 0
          ? t('settings.calendarImported', {
              count: result.imported,
              skipped: result.skipped
            })
          : t('settings.calendarImportedNone', { skipped: result.skipped })
      )
    } catch (importError) {
      setError(t('settings.calendarAddFailed', { error: String(importError) }))
    } finally {
      setBusy(null)
    }
  }

  const refreshSource = async (source: CalendarSource): Promise<void> => {
    if (busy) return
    setBusy(source.id)
    setError(null)
    setFeedback(null)
    try {
      const pulled = await window.polaris.calendar.refreshSource(source.id)
      await load()
      if (pulled.lastError) setError(t('settings.calendarFailed', { error: pulled.lastError }))
    } catch (refreshError) {
      setError(t('settings.calendarRefreshFailed', { error: String(refreshError) }))
    } finally {
      setBusy(null)
    }
  }

  const refreshAll = async (): Promise<void> => {
    if (busy) return
    setBusy('refresh-all')
    setError(null)
    try {
      await window.polaris.calendar.refreshAll()
      await load()
    } catch (refreshError) {
      setError(t('settings.calendarRefreshFailed', { error: String(refreshError) }))
    } finally {
      setBusy(null)
    }
  }

  const toggleEnabled = async (source: CalendarSource, enabled: boolean): Promise<void> => {
    try {
      await window.polaris.calendar.updateSource({ id: source.id, enabled })
      await load()
    } catch (toggleError) {
      setError(String(toggleError))
    }
  }

  const changeRefresh = async (source: CalendarSource, hours: number): Promise<void> => {
    try {
      await window.polaris.calendar.updateSource({ id: source.id, refreshHours: hours })
      await load()
    } catch (changeError) {
      setError(String(changeError))
    }
  }

  const confirmRemove = async (): Promise<void> => {
    if (!removeTarget) return
    const target = removeTarget
    setRemoveTarget(null)
    try {
      await window.polaris.calendar.removeSource(target.id)
      await load()
    } catch (removeError) {
      setError(t('settings.calendarRemoveFailed', { error: String(removeError) }))
    }
  }

  const formatChecked = (iso: string | null): string =>
    iso ? formatCompletedAt(iso, locale) : t('settings.calendarNever')

  // 事件日期范围：让「数据其实在 2027 年」一眼可见，而不是只看到同步成功。
  const formatRange = (range: { from: string; to: string }): string => {
    const format = (iso: string): string =>
      new Date(iso).toLocaleDateString(locale === 'en' ? 'en-US' : 'zh-CN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      })
    return range.from === range.to
      ? format(range.from)
      : `${format(range.from)} – ${format(range.to)}`
  }

  return (
    <>
      <section className="settings-card">
        <div className="settings-card-label">{t('settings.calendarGroup')}</div>
        <div className="settings-row-desc">{t('settings.calendarDesc')}</div>
        <div className="settings-row-desc settings-calendar-privacy">
          {t('settings.calendarPrivacy')}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-label">{t('settings.calendarAdd')}</div>
        <div className="calendar-add-row">
          <input
            className="calendar-input calendar-add-url"
            type="url"
            value={url}
            placeholder={t('settings.calendarAddUrlPlaceholder')}
            aria-label={t('settings.calendarAddUrl')}
            onChange={(event) => setUrl(event.target.value)}
            spellCheck={false}
          />
          <input
            className="calendar-input calendar-add-name"
            type="text"
            value={name}
            placeholder={t('settings.calendarAddName')}
            aria-label={t('settings.calendarAddName')}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
          />
          <select
            className="calendar-refresh-select"
            value={refreshHours}
            aria-label={t('settings.calendarAuto')}
            onChange={(event) => setRefreshHours(Number(event.target.value))}
          >
            {REFRESH_OPTIONS.map((hours) => (
              <option key={hours} value={hours}>
                {refreshHoursLabel(hours)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="backup-btn backup-btn--small"
            disabled={busy !== null || !url.trim()}
            onClick={() => void addSource()}
          >
            {t('settings.calendarAdd')}
          </button>
          <button
            type="button"
            className="backup-btn backup-btn--small"
            disabled={busy !== null}
            onClick={() => void importFile()}
          >
            {t('settings.calendarImport')}
          </button>
        </div>
        {feedback && <div className="settings-row-desc">{feedback}</div>}
        {error && (
          <div className="settings-row-desc is-error" role="alert">
            {error}
          </div>
        )}
      </section>

      <section className="settings-card">
        <SettingsRow title={t('settings.calendarSourcesGroup')}>
          <button
            type="button"
            className="backup-btn backup-btn--small"
            disabled={busy !== null || sources.length === 0}
            onClick={() => void refreshAll()}
          >
            {t('settings.calendarRefreshAll')}
          </button>
        </SettingsRow>

        {loading ? (
          <div className="settings-row-desc">{t('settings.calendarEmpty')}</div>
        ) : sources.length === 0 ? (
          <div className="settings-row-desc">{t('settings.calendarEmpty')}</div>
        ) : (
          sources.map((source) => (
            <div className="calendar-source" key={source.id}>
              <span
                className="calendar-source-dot"
                style={{ background: source.color }}
                aria-hidden="true"
              />
              <div className="calendar-source-main">
                <div className="settings-row-title">
                  {source.name}
                  <span className="calendar-source-kind">
                    {source.kind === 'file'
                      ? t('settings.calendarKindFile')
                      : t('settings.calendarKindUrl')}
                  </span>
                </div>
                <div className="settings-row-desc calendar-source-target">
                  {source.kind === 'file' ? source.filePath : source.url}
                </div>
                <div className={`settings-row-desc ${source.lastError ? 'is-error' : ''}`}>
                  {source.lastError
                    ? t('settings.calendarFailed', { error: source.lastError })
                    : !source.lastCheckedAt
                      ? t('settings.calendarNever')
                      : (eventCounts[source.id] ?? 0) === 0
                        ? t('settings.calendarNoEvents')
                        : `${t('settings.calendarChecked', {
                            time: formatChecked(source.lastCheckedAt)
                          })} · ${t('settings.calendarEventCount', {
                            count: eventCounts[source.id] ?? 0
                          })}${eventRanges[source.id] ? ` · ${formatRange(eventRanges[source.id])}` : ''}`}
                </div>
              </div>
              <div className="calendar-source-actions">
                {eventRanges[source.id] && (
                  <button
                    type="button"
                    className="calendar-source-link"
                    onClick={() => void window.polaris.app.openCalendarAt(eventRanges[source.id].from)}
                  >
                    {t('settings.calendarOpenInCalendar')}
                  </button>
                )}
                <select
                  className="calendar-refresh-select"
                  value={source.refreshHours}
                  aria-label={t('settings.calendarAuto')}
                  onChange={(event) =>
                    void changeRefresh(source, Number(event.target.value))
                  }
                >
                  {REFRESH_OPTIONS.map((hours) => (
                    <option key={hours} value={hours}>
                      {refreshHoursLabel(hours)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="calendar-source-btn"
                  aria-label={t('settings.calendarRefresh')}
                  title={t('settings.calendarRefresh')}
                  disabled={busy !== null}
                  onClick={() => void refreshSource(source)}
                >
                  <RefreshCw
                    size={14}
                    className={busy === source.id ? 'calendar-source-spin' : undefined}
                    aria-hidden="true"
                  />
                </button>
                <Switch
                  checked={source.enabled}
                  label={t('settings.calendarEnable')}
                  onToggle={() => void toggleEnabled(source, !source.enabled)}
                />
                <button
                  type="button"
                  className="calendar-source-btn"
                  aria-label={t('settings.calendarRemove')}
                  title={t('settings.calendarRemove')}
                  onClick={() => setRemoveTarget(source)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      {removeTarget && (
        <ConfirmDialog
          message={t('settings.calendarRemoveConfirm', { name: removeTarget.name })}
          confirmLabel={t('settings.calendarRemove')}
          onConfirm={() => void confirmRemove()}
          onClose={() => setRemoveTarget(null)}
        />
      )}
    </>
  )
}
