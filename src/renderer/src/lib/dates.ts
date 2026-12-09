import { endOfDay, format, isAfter, isBefore, isToday, startOfDay } from 'date-fns'
import { enUS, zhCN } from 'date-fns/locale'
import { formatParsedDue } from '@shared/quickAddParse'
import { DEFAULT_LOCALE, translate, type Locale } from '@shared/i18n'

export function isTodayOrOverdue(value: string | null): boolean {
  if (!value) return false
  const date = new Date(value)
  return isToday(date) || isBefore(date, startOfDay(new Date()))
}

export function isUpcoming(value: string | null): boolean {
  if (!value) return false
  return isAfter(new Date(value), endOfDay(new Date()))
}

export type TaskTimeBucket = 'today' | 'upcoming' | 'none'

/**
 * 时间视图的归属：有截止看截止；没有截止但有提醒看提醒；两者都没有 = none。
 * 截止优先——有截止的任务不会因为提醒日期再出现在另一个视图。
 * 过去的时间（截止或提醒）都归「今天」，但提醒本身不产生逾期语义。
 */
export function taskTimeBucket(
  task: { dueAt: string | null; remindAt: string | null },
  now: Date = new Date()
): TaskTimeBucket {
  const anchor = task.dueAt ?? task.remindAt
  if (!anchor) return 'none'
  const date = new Date(anchor)
  if (Number.isNaN(date.getTime())) return 'none'
  return date.getTime() <= endOfDay(now).getTime() ? 'today' : 'upcoming'
}

export function isOverdue(value: string | null, allDay = false): boolean {
  if (!value) return false
  const date = new Date(value)
  // 全天任务的 dueAt 是当天 00:00；当天整天都不算逾期，跨天才算。
  if (allDay) return isBefore(startOfDay(date), startOfDay(new Date()))
  return isBefore(date, new Date())
}

type FormatDueOptions = {
  /** 只有日期没有时刻的读数（全天任务）：不显示 00:00，也不在当天标逾期。 */
  timeExplicit?: boolean
  /** 提醒时间、已完成任务不适用「已逾期」语义。 */
  markOverdue?: boolean
  /** 行已经放在「今天」分组里时用：当天的读数只留时刻，全天任务返回空串。 */
  compact?: boolean
}

// One formatter for the whole app: quick-add chips, task rows, detail, palette,
// reminder and the submit receipt all read the same truth table. Contexts that
// are not deadlines opt out of the overdue prefix instead of inventing a
// second formatter.
export function formatDue(
  value: string | null,
  locale: Locale = DEFAULT_LOCALE,
  options: FormatDueOptions = {}
): string {
  return formatParsedDue(
    value,
    options.timeExplicit ?? true,
    new Date(),
    locale,
    undefined,
    options.markOverdue ?? true,
    options.compact ?? false
  )
}

export function formatHeaderDate(locale: Locale = DEFAULT_LOCALE): string {
  return locale === 'en'
    ? format(new Date(), 'MMM d · EEEE', { locale: enUS })
    : format(new Date(), 'M月d日 · EEEE', { locale: zhCN })
}

/** 本地日键（y-m-d）→「12月8日」/「Dec 8」：统计页跳转的筛选提示用。 */
export function formatDayKey(day: string, locale: Locale = DEFAULT_LOCALE): string {
  const [year, month, date] = day.split('-').map(Number)
  if (!year || !month || !date) return day
  const value = new Date(year, month - 1, date)
  return locale === 'en'
    ? format(value, 'MMM d', { locale: enUS })
    : format(value, 'M月d日', { locale: zhCN })
}

function formatStamp(value: string, locale: Locale): string {
  const date = new Date(value)
  if (isToday(date)) {
    return `${translate(locale, 'dates.today')} ${format(date, 'HH:mm')}`
  }
  const sameYear = date.getFullYear() === new Date().getFullYear()
  if (locale === 'en') {
    return format(date, sameYear ? 'MMM d, HH:mm' : 'MMM d, yyyy HH:mm', { locale: enUS })
  }
  return format(date, `${sameYear ? '' : 'yyyy年'}M月d日 HH:mm`, { locale: zhCN })
}

// 回收站的删除时间：formatDue 会给过去的瞬间加「已逾期」前缀，语义不合，
// 所以按同样的风格只保留日期事实（今天精确到分钟，跨年补年份）。
export function formatDeletedAt(value: string, locale: Locale = DEFAULT_LOCALE): string {
  return formatStamp(value, locale)
}

// 完成时刻：与删除时间同风格——只陈述日期事实（今天精确到分钟，跨年补年份），
// 不加「已逾期」前缀。迁移 4 前完成的任务 completedAt 为 null，由调用方如实显示「未记录」，绝不猜补。
export function formatCompletedAt(value: string, locale: Locale = DEFAULT_LOCALE): string {
  return formatStamp(value, locale)
}

export function todayAt(hour: number, minute: number): string {
  const date = new Date()
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}

export function tomorrowAt(hour: number, minute: number): string {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}