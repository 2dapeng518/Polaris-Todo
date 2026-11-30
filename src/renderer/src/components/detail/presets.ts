import type { Task } from '@shared/types'
import type { Translate } from '../../stores/useLocaleStore'
import { todayAt, tomorrowAt } from '../../lib/dates'

// 详情弹层的纯函数预设工厂：只读时钟与任务字段，不碰 DOM / store。
// 相对预设（「1小时后」等）每次渲染重算，保持诚实；调用方只冻结种子值。

export type Preset = { label: string; value: string }

// duePresets / reminderPresets 共用的尾部整理：按 ISO 值去重（保留先出现者的
// 标签），再按时间升序。两处逻辑此前逐字相同，抽到这里保证不会各自漂移。
function dedupeAndSort(items: Preset[]): Preset[] {
  const seen = new Set<string>()
  return items
    .filter((item) => {
      if (seen.has(item.value)) return false
      seen.add(item.value)
      return true
    })
    .sort((a, b) => new Date(a.value).getTime() - new Date(b.value).getTime())
}

export function defaultReminderAt(task: Task): string {
  const now = Date.now()
  if (task.dueAt) {
    const due = new Date(task.dueAt).getTime()
    const before = due - 10 * 60 * 1000
    if (before > now + 60 * 1000) return new Date(before).toISOString()
    if (due > now + 60 * 1000) {
      return new Date(Math.min(now + 60 * 1000, due - 60 * 1000)).toISOString()
    }
  }
  return new Date(now + 60 * 60 * 1000).toISOString()
}

/**
 * 快捷截止：今天 18:00 → 今天 20:00 → 明天 09:00 里第一个还留足 15 分钟提前量
 * 的槽位。传入 currentDueAt 时跳过与当前截止同一分钟的槽位——按钮永远表示
 * 「往后推一格」，不会点了等于没点；确实没有更晚的槽位时返回 null，调用方
 * 隐藏按钮。
 */
export function quickDuePreset(t: Translate): Preset
export function quickDuePreset(t: Translate, currentDueAt: string | null): Preset | null
export function quickDuePreset(t: Translate, currentDueAt?: string | null): Preset | null {
  const now = Date.now()
  const minLead = 15 * 60 * 1000

  const candidates: Preset[] = [
    { label: t('detail.todayAt', { time: '18:00' }), value: todayAt(18, 0) },
    { label: t('detail.tonightAt', { time: '20:00' }), value: todayAt(20, 0) },
    { label: t('detail.tomorrowAt', { time: '09:00' }), value: tomorrowAt(9, 0) }
  ].filter((preset) => new Date(preset.value).getTime() >= now + minLead)

  // 明天 09:00 恒晚于 now + 15 分钟，candidates 不会为空。
  const currentMinute = currentDueAt
    ? Math.floor(new Date(currentDueAt).getTime() / 60000)
    : null
  const isCurrent = (value: string) =>
    currentMinute !== null && Math.floor(new Date(value).getTime() / 60000) === currentMinute

  return candidates.find((preset) => !isCurrent(preset.value)) ?? null
}

export function duePresets(t: Translate): Preset[] {
  const quick = quickDuePreset(t)
  return dedupeAndSort([
    { label: t('detail.hourLater'), value: new Date(Date.now() + 60 * 60 * 1000).toISOString() },
    ...(quick ? [quick] : []),
    { label: t('detail.tomorrowAt', { time: '09:00' }), value: tomorrowAt(9, 0) }
  ])
}

export function reminderPresets(task: Task, t: Translate): Preset[] {
  const now = Date.now()
  const items: Preset[] = []

  if (task.dueAt) {
    const due = new Date(task.dueAt).getTime()
    if (due > now + 60 * 1000) {
      items.push({ label: t('detail.dueAt'), value: task.dueAt })
    }
    const before10 = due - 10 * 60 * 1000
    if (before10 > now + 60 * 1000) {
      items.push({ label: t('detail.advance10'), value: new Date(before10).toISOString() })
    }
    const before60 = due - 60 * 60 * 1000
    if (before60 > now + 60 * 1000) {
      items.push({ label: t('detail.advance1h'), value: new Date(before60).toISOString() })
    }
  }

  items.push({ label: t('detail.hourLater'), value: new Date(now + 60 * 60 * 1000).toISOString() })

  const tomorrow = tomorrowAt(9, 0)
  if (new Date(tomorrow).getTime() > now + 60 * 1000) {
    items.push({ label: t('detail.tomorrowAt', { time: '09:00' }), value: tomorrow })
  }

  return dedupeAndSort(items)
}