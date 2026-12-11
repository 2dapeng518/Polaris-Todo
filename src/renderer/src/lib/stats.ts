import { translate, type Locale } from '@shared/i18n'
import type { Project, Task } from '@shared/types'

export type StatsRange = 7 | 30

/** 趋势柱里的一段颜色。project 用项目自己的颜色；none 是「无项目」（灰）；
 *  other 是没排进前几名的小项目并成的「其他」（斜纹）。 */
export type TrendSegmentKind = 'project' | 'none' | 'other'

export type TrendSegment = {
  key: string
  kind: TrendSegmentKind
  count: number
}

export type TrendDay = {
  // 本地日键 y-m-d，只在本模块内用于稳定 key。
  key: string
  label: string
  count: number
  // 从柱底到柱顶排列，只列当天有完成记录的类目。
  segments: TrendSegment[]
}

/** 趋势图图例的一项，key 与 TrendSegment.key 对应。 */
export type TrendLegendItem = {
  key: string
  kind: TrendSegmentKind
  name: string
  color: string | null
  count: number
}

export type ProjectSlice = {
  // null 代表「无项目」，与 Task.projectId 同口径。
  id: string | null
  name: string
  color: string | null
  count: number
}

export type StatsSnapshot = {
  todayDone: number
  weekDone: number
  totalDone: number
  // 分母是「完成且设过截止时间」的任务；没有分母时给 null，界面显示 —。
  onTimeRate: number | null
  onTimeCount: number
  dueCount: number
  // 迁移 4 之前完成的行 completedAt 为 null，只计入 totalDone 与项目分布。
  untimed: number
  trend: TrendDay[]
  trendTotal: number
  // 只列区间内有完成记录的类目，顺序与柱子从底到顶一致。
  trendLegend: TrendLegendItem[]
  distribution: ProjectSlice[]
}

// 趋势柱最多给三个项目保留自己的颜色，其余并成「其他」：色段再多就认不出来，
// 图例也太长。
const TREND_PROJECT_LIMIT = 3
const NONE_KEY = 'none'
const OTHER_KEY = 'other'
const projectKey = (id: string) => `project:${id}`

function startOfToday(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

/** 今天在趋势图里的日键；统计页的「今日完成」点进来就用它筛选。 */
export function todayDayKey(now: Date): string {
  return dayKey(now)
}

// 「本周」从周一起算到今天结束：周日 getDay() = 0，退 6 天；周一退 0 天。
function weekWindow(now: Date): { start: number; end: number } {
  const today = startOfToday(now)
  const monday = addDays(today, -((now.getDay() + 6) % 7))
  return { start: monday.getTime(), end: addDays(today, 1).getTime() }
}

// 用本地年月日构造而不是加减毫秒：DST 切换日不是 24 小时。
function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}

function dayLabel(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`
}

// completedAt 是 ISO UTC 字符串；按浏览器本地日分组是渲染层的职责。
function completedTime(task: Pick<Task, 'completed' | 'completedAt'>): number | null {
  if (!task.completed || !task.completedAt) return null
  const time = Date.parse(task.completedAt)
  return Number.isFinite(time) ? time : null
}

// 项目可能已被删除而任务还留着 projectId：按无项目口径归并，key 也用 null。
function projectSliceKey(task: Pick<Task, 'projectId'>, projects: Project[]): string | null {
  return task.projectId && projects.some((item) => item.id === task.projectId)
    ? task.projectId
    : null
}

/** 统计页的数字点进来时带的筛选，只作用于「已完成」视图。 */
export type CompletedDrill =
  // 本地日键，与 TrendDay.key 同形。
  | { kind: 'day'; day: string }
  // 周一到今天。
  | { kind: 'week' }
  // null 代表「无项目」，与 ProjectSlice.id 同口径。
  | { kind: 'project'; projectId: string | null }

/** 口径必须和 deriveStats 一致：跳过去看到的条数要等于统计页上的数字。 */
export function matchesCompletedDrill(
  task: Pick<Task, 'completed' | 'completedAt' | 'projectId'>,
  drill: CompletedDrill,
  projects: Project[],
  now: Date
): boolean {
  if (drill.kind === 'project') return projectSliceKey(task, projects) === drill.projectId
  const time = completedTime(task)
  if (time === null) return false
  if (drill.kind === 'day') return dayKey(new Date(time)) === drill.day
  const week = weekWindow(now)
  return time >= week.start && time < week.end
}

// 趋势柱按项目分段：只数区间内的完成记录。完成数前三的项目各保留自己的颜色
// （同数按侧栏顺序），其余并成「其他」；「无项目」永远单独一段、排在最上面。
// 返回图例，同时把分段写进每一天。
function segmentTrend(
  trend: TrendDay[],
  partsByDay: Map<string, Map<string | null, number>>,
  projects: Project[],
  locale: Locale
): TrendLegendItem[] {
  const counted = new Map<string, number>()
  for (const parts of partsByDay.values()) {
    for (const [key, count] of parts) {
      if (key !== null) counted.set(key, (counted.get(key) ?? 0) + count)
    }
  }
  const ranked = projects
    .map((project, order) => ({ project, order, count: counted.get(project.id) ?? 0 }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .slice(0, TREND_PROJECT_LIMIT)
  const keptIds = new Set(ranked.map((entry) => entry.project.id))
  let otherTotal = 0
  let noneTotal = 0

  for (const day of trend) {
    const parts = partsByDay.get(day.key)
    const segments: TrendSegment[] = []
    for (const entry of ranked) {
      const count = parts?.get(entry.project.id) ?? 0
      if (count > 0) {
        segments.push({ key: projectKey(entry.project.id), kind: 'project', count })
      }
    }
    let other = 0
    let none = 0
    for (const [key, count] of parts ?? []) {
      if (key === null) none += count
      else if (!keptIds.has(key)) other += count
    }
    if (other > 0) segments.push({ key: OTHER_KEY, kind: 'other', count: other })
    if (none > 0) segments.push({ key: NONE_KEY, kind: 'none', count: none })
    otherTotal += other
    noneTotal += none
    day.segments = segments
  }

  const legend: TrendLegendItem[] = ranked.map((entry) => ({
    key: projectKey(entry.project.id),
    kind: 'project',
    name: entry.project.name,
    color: entry.project.color,
    count: entry.count
  }))
  if (otherTotal > 0) {
    legend.push({
      key: OTHER_KEY,
      kind: 'other',
      name: translate(locale, 'stats.otherProjects'),
      color: null,
      count: otherTotal
    })
  }
  if (noneTotal > 0) {
    legend.push({
      key: NONE_KEY,
      kind: 'none',
      name: translate(locale, 'detail.noProject'),
      color: null,
      count: noneTotal
    })
  }
  return legend
}

export function deriveStats(
  tasks: Task[],
  projects: Project[],
  now: Date,
  range: StatsRange,
  locale: Locale = 'zh-CN'
): StatsSnapshot {
  const today = startOfToday(now)
  const todayStart = today.getTime()
  const tomorrowStart = addDays(today, 1).getTime()
  const weekStart = weekWindow(now).start

  const trendStart = addDays(today, -(range - 1))
  const trendBuckets = new Map<string, TrendDay>()
  // 每天按项目（null = 无项目）的完成数，算完再并成色段。
  const partsByDay = new Map<string, Map<string | null, number>>()
  for (let index = 0; index < range; index += 1) {
    const date = addDays(trendStart, index)
    trendBuckets.set(dayKey(date), {
      key: dayKey(date),
      label: dayLabel(date),
      count: 0,
      segments: []
    })
  }

  const distribution = new Map<string | null, ProjectSlice>()
  let todayDone = 0
  let weekDone = 0
  let totalDone = 0
  let untimed = 0
  let onTimeCount = 0
  let dueCount = 0

  for (const task of tasks) {
    if (!task.completed) continue
    totalDone += 1

    const sliceKey = projectSliceKey(task, projects)
    const project = sliceKey ? projects.find((item) => item.id === sliceKey) : undefined
    const slice = distribution.get(sliceKey) ?? {
      id: sliceKey,
      name: project?.name ?? translate(locale, 'detail.noProject'),
      color: project?.color ?? null,
      count: 0
    }
    slice.count += 1
    distribution.set(sliceKey, slice)

    const time = completedTime(task)
    if (time === null) {
      untimed += 1
      continue
    }

    if (time >= todayStart && time < tomorrowStart) todayDone += 1
    if (time >= weekStart && time < tomorrowStart) weekDone += 1

    const bucket = trendBuckets.get(dayKey(new Date(time)))
    if (bucket) {
      bucket.count += 1
      let parts = partsByDay.get(bucket.key)
      if (!parts) {
        parts = new Map()
        partsByDay.set(bucket.key, parts)
      }
      parts.set(sliceKey, (parts.get(sliceKey) ?? 0) + 1)
    }

    if (task.dueAt) {
      const dueTime = Date.parse(task.dueAt)
      if (Number.isFinite(dueTime)) {
        dueCount += 1
        if (time <= dueTime) onTimeCount += 1
      }
    }
  }

  const slices = [...distribution.values()].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count
    // 同数时项目按名称，无项目压到最后，避免它抢在具体项目前面。
    if (a.id === null) return 1
    if (b.id === null) return -1
    return a.name.localeCompare(b.name, locale === 'en' ? 'en' : 'zh-Hans-CN')
  })

  const trend = [...trendBuckets.values()]
  const trendLegend = segmentTrend(trend, partsByDay, projects, locale)

  return {
    todayDone,
    weekDone,
    totalDone,
    onTimeRate: dueCount === 0 ? null : onTimeCount / dueCount,
    onTimeCount,
    dueCount,
    untimed,
    trend,
    trendTotal: trend.reduce((sum, day) => sum + day.count, 0),
    trendLegend,
    distribution: slices
  }
}
