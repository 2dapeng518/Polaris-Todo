import { format, formatDistanceStrict, isSameDay } from 'date-fns'
import { zhCN, enUS } from 'date-fns/locale'
import type { Task } from '@shared/types'
import type { Locale, MessageKey } from '@shared/i18n'
import type { Translate } from '../../stores/useLocaleStore'
import { formatDue } from '../../lib/dates'
import type { ScheduleKind } from './types'

// 详情面板的纯展示文案助手：只读任务字段与时钟，不碰 store / DOM。

export function priorityLabel(value: number, t: Translate): string {
  return t(`detail.priority.${value}` as MessageKey)
}

/**
 * 相对时间读数：未来说「还剩 3 小时」，而不是 date-fns 中文默认的
 * 「3 小时内」——后者读作一个时间窗，不像倒计时。过去保持「3 小时前」。
 * now 可注入，verify:pure 用它钉死文案。
 */
export function relativeTime(
  value: string | null,
  locale: Locale,
  now: Date = new Date()
): string {
  if (!value) return ''
  try {
    const target = new Date(value)
    if (Number.isNaN(target.getTime())) return ''
    const options = { locale: locale === 'en' ? enUS : zhCN }
    if (target.getTime() > now.getTime()) {
      const distance = formatDistanceStrict(now, target, options)
      return locale === 'en' ? `in ${distance}` : `还剩 ${distance}`
    }
    const distance = formatDistanceStrict(target, now, options)
    return locale === 'en' ? `${distance} ago` : `${distance}前`
  } catch {
    return ''
  }
}

export function reminderSummary(task: Task, t: Translate, locale: Locale): string {
  if (!task.remindAt) return ''
  if (!task.dueAt) return formatDue(task.remindAt, locale, { markOverdue: false })
  const minutes = Math.round(
    (new Date(task.dueAt).getTime() - new Date(task.remindAt).getTime()) / 60000
  )
  if (minutes === 0) return t('detail.dueAt')
  // 超过一周的提前量用绝对时刻更直观；一周内按天/小时/分钟说人话。
  if (minutes > 7 * 24 * 60) return formatDue(task.remindAt, locale, { markOverdue: false })
  if (minutes > 0 && minutes % (24 * 60) === 0)
    return t('detail.advanceDays', { count: minutes / (24 * 60) })
  if (minutes > 0 && minutes % 60 === 0) return t('detail.advanceHours', { count: minutes / 60 })
  if (minutes > 0) return t('detail.advanceMinutes', { count: minutes })
  return formatDue(task.remindAt, locale, { markOverdue: false })
}

export function popoverLabel(kind: ScheduleKind, t: Translate): string {
  if (kind === 'due') return t('detail.popover.due')
  if (kind === 'time') return t('detail.popover.time')
  if (kind === 'reminder') return t('detail.popover.reminder')
  if (kind === 'repeat') return t('detail.popover.repeat')
  if (kind === 'tags') return t('detail.tags')
  if (kind === 'project') return t('detail.project')
  if (kind === 'priority') return t('detail.priority')
  return t('detail.addProperty')
}

// 「时间」行的读数：HH:mm – HH:mm（同日）或带日期的跨天范围；全天只看日期，
// 忽略钟点（钟点原样保留在字段里，取消全天后恢复显示）。
export function timeSummary(task: Task, t: Translate): string {
  if (!task.startAt && !task.endAt) return ''
  if (task.allDay) {
    if (!task.startAt) return t('detail.time.allDay')
    if (task.endAt && !isSameDay(new Date(task.startAt), new Date(task.endAt))) {
      const range = `${format(new Date(task.startAt), 'M/d')} – ${format(new Date(task.endAt), 'M/d')}`
      return t('detail.time.allDayRange', { range })
    }
    return t('detail.time.allDay')
  }
  if (task.startAt && task.endAt) {
    const sameDay = isSameDay(new Date(task.startAt), new Date(task.endAt))
    return sameDay
      ? `${format(new Date(task.startAt), 'HH:mm')} – ${format(new Date(task.endAt), 'HH:mm')}`
      : `${format(new Date(task.startAt), 'M/d HH:mm')} – ${format(new Date(task.endAt), 'M/d HH:mm')}`
  }
  if (task.startAt) return format(new Date(task.startAt), 'HH:mm')
  return `→ ${format(new Date(task.endAt as string), 'HH:mm')}`
}