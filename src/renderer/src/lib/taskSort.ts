import type { Task } from '@shared/types'
import type { TaskSortKey } from '../stores/useViewPrefsStore'

// 任务列表的视图排序：只决定未完成区的先后。截止时间键复刻 DB 的默认顺序
//（截止 → 优先级 → 创建），其余键换一个主轴、把截止/创建当平局裁断。

function compareDue(a: Task, b: Task): number {
  if (!a.dueAt && !b.dueAt) return 0
  if (!a.dueAt) return 1
  if (!b.dueAt) return -1
  if (a.dueAt === b.dueAt) return 0
  return a.dueAt < b.dueAt ? -1 : 1
}

function compareCreated(a: Task, b: Task): number {
  if (a.createdAt === b.createdAt) return 0
  // 新建的在前。
  return a.createdAt < b.createdAt ? 1 : -1
}

export function compareTasksForView(a: Task, b: Task, key: TaskSortKey): number {
  if (key === 'priority') {
    if (b.priority !== a.priority) return b.priority - a.priority
    return compareDue(a, b) || compareCreated(a, b)
  }
  if (key === 'created') return compareCreated(a, b)
  if (key === 'title') return a.title.localeCompare(b.title, 'zh-CN')
  return compareDue(a, b) || b.priority - a.priority || compareCreated(a, b)
}