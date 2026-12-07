import type { Task } from './types'

/** 桌面小组件只依赖任务的一小撮字段：纯函数取最小输入，测试不必造整行。 */
export type WidgetTaskLike = Pick<
  Task,
  'id' | 'title' | 'completed' | 'dueAt' | 'allDay' | 'priority' | 'projectId' | 'deletedAt'
>

function endOfToday(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime()
}

/**
 * 小组件的「今日」口径：未完成、有截止、截止不晚于今天 23:59:59。
 * 逾期任务按截止升序自然排在前面；同一时刻按优先级降序（与主列表的平局规则一致）。
 * now 由调用方注入，保持纯函数与时区无关（日期按本地墙钟解读）。
 */
export function selectWidgetTasks<T extends WidgetTaskLike>(tasks: readonly T[], now: Date): T[] {
  const end = endOfToday(now)

  return tasks
    .filter((task) => !task.completed && !task.deletedAt && Boolean(task.dueAt))
    .filter((task) => {
      const due = new Date(task.dueAt as string).getTime()
      return Number.isFinite(due) && due <= end
    })
    .sort((a, b) => {
      const dueA = new Date(a.dueAt as string).getTime()
      const dueB = new Date(b.dueAt as string).getTime()
      return dueA - dueB || b.priority - a.priority
    })
}

/** 与主列表同口径：今天之前到期的记为逾期；有时刻的任务过了时刻即逾期。 */
export function isWidgetTaskOverdue(
  task: Pick<Task, 'dueAt' | 'allDay'>,
  now: Date
): boolean {
  if (!task.dueAt) return false
  const due = new Date(task.dueAt)
  if (Number.isNaN(due.getTime())) return false
  if (task.allDay) {
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const dueStart = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime()
    return dueStart < todayStart
  }
  return due.getTime() < now.getTime()
}

/** 今日进度：和主界面的进度环同口径——今天/逾期范围内的已完成 ÷ 全部（含已完成）。 */
export function widgetDayProgress<T extends WidgetTaskLike>(
  tasks: readonly T[],
  now: Date
): { done: number; total: number } {
  const end = endOfToday(now)
  let done = 0
  let total = 0
  for (const task of tasks) {
    if (task.deletedAt || !task.dueAt) continue
    const due = new Date(task.dueAt).getTime()
    if (!Number.isFinite(due) || due > end) continue
    total += 1
    if (task.completed) done += 1
  }
  return { done, total }
}

/** 「接下来」：未完成、截止在今天之后，按截止升序、同刻优先级降序，取前 limit 条。 */
export function selectUpcomingWidgetTasks<T extends WidgetTaskLike>(
  tasks: readonly T[],
  now: Date,
  limit = 3
): T[] {
  const end = endOfToday(now)
  return tasks
    .filter((task) => !task.completed && !task.deletedAt && Boolean(task.dueAt))
    .filter((task) => {
      const due = new Date(task.dueAt as string).getTime()
      return Number.isFinite(due) && due > end
    })
    .sort((a, b) => {
      const dueA = new Date(a.dueAt as string).getTime()
      const dueB = new Date(b.dueAt as string).getTime()
      return dueA - dueB || b.priority - a.priority
    })
    .slice(0, Math.max(0, limit))
}