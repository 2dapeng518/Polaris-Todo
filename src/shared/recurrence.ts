import { RRule } from 'rrule'
import { DEFAULT_LOCALE, translate, type Locale, type MessageKey } from './i18n'

export type RecurrencePreset = {
  label: string
  rule: string | null
}

/** 重复推进的锚点：按到期日（默认，下一次严格晚于当前到期）或按完成日
 *  （以完成时刻为序列锚点，提前/逾期完成都从完成那天重新起算）。 */
export type RecurrenceAnchor = 'due' | 'completion'

export const RECURRENCE_PRESETS: RecurrencePreset[] = [
  { label: '不重复', rule: null },
  { label: '每天', rule: 'FREQ=DAILY' },
  { label: '工作日', rule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' },
  { label: '每周', rule: 'FREQ=WEEKLY' },
  { label: '每月', rule: 'FREQ=MONTHLY' },
  { label: '每年', rule: 'FREQ=YEARLY' }
]

const PRESET_LABEL_KEYS: Record<string, MessageKey> = {
  '': 'recurrence.none',
  'FREQ=DAILY': 'recurrence.daily',
  'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR': 'recurrence.weekdays',
  'FREQ=WEEKLY': 'recurrence.weekly',
  'FREQ=MONTHLY': 'recurrence.monthly',
  'FREQ=YEARLY': 'recurrence.yearly'
}

/** 显示标签按当前语言取；规则字符串本身永远是唯一真源。 */
export function recurrenceLabel(
  rule: string | null,
  locale: Locale = DEFAULT_LOCALE
): string {
  const key = PRESET_LABEL_KEYS[rule ?? '']
  return translate(locale, key ?? 'recurrence.custom')
}

/** 预设之外的规则一律算自定义；不要拿翻译后的文案反推。 */
export function isCustomRecurrence(rule: string | null): boolean {
  return rule !== null && !RECURRENCE_PRESETS.some((preset) => preset.rule === rule)
}

export function isValidRecurrenceRule(rule: string): boolean {
  if (/(^|;)COUNT=/i.test(rule) || /(^|;)UNTIL=/i.test(rule)) return false

  try {
    const options = RRule.parseString(rule)
    return Boolean(options.freq)
  } catch {
    return false
  }
}

// rrule treats a Date's UTC fields as a floating wall clock. Polaris stores UTC
// instants but repeats by local wall time (18:00 stays 18:00, Monday stays Monday).
function toWallTime(date: Date): Date {
  return new Date(
    Date.UTC(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
      date.getMilliseconds()
    )
  )
}

function fromWallTime(date: Date): Date {
  return new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds()
  )
}

/** 完成日锚点的取整：保留到分钟，下一次实例不带完成时刻的秒/毫秒零头。 */
function minuteFloor(date: Date): Date {
  const next = new Date(date)
  next.setSeconds(0, 0)
  return next
}

// interval 为月步进（预设「每月」=1，自定义「每 N 月」=N）：序列月锚定在
// due 所在月 + k*interval，与 rrule 的 dtstart 锚定一致；目标月没有该日号时
// 钳到月末（1/31 → 2/28），绝不整月跳过。
export function nextMonthlyClamped(due: Date, now: Date, interval = 1): Date | null {
  // 非法日期直接拒绝：没有这道守卫，下面的无上限循环在 NaN 输入下不会终止。
  if (Number.isNaN(due.getTime()) || Number.isNaN(now.getTime())) return null
  const anchor = now.getTime() > due.getTime() ? now : due
  return monthlySequence(due, interval, anchor)
}

// 月频序列的公共实现：日号与时分秒取 anchorDate，候选必须同时晚于 anchorDate
// 与 mustExceed。到期日模式传 due 与 max(due, now)；完成日模式传完成时刻与
// 自身（序列从完成那天重新起算）。
function monthlySequence(anchorDate: Date, interval: number, mustExceed: Date): Date | null {
  if (Number.isNaN(anchorDate.getTime()) || Number.isNaN(mustExceed.getTime())) return null
  // 间隔防御：只接受 ≥1 的整数，其余退回 1（调用方来自受限的规则解析）。
  const step = Number.isInteger(interval) && interval >= 1 ? interval : 1

  const day = anchorDate.getDate()
  const hours = anchorDate.getHours()
  const minutes = anchorDate.getMinutes()
  const seconds = anchorDate.getSeconds()
  const milliseconds = anchorDate.getMilliseconds()

  // 取第一个不早于 mustExceed 所在月的序列月：更早的序列月必然无解。
  // k 至少为 1——锚点当月的钳制候选恰好等于锚点本身，永远不满足「严格晚于」。
  const monthsFromAnchor =
    (mustExceed.getFullYear() - anchorDate.getFullYear()) * 12 +
    (mustExceed.getMonth() - anchorDate.getMonth())
  let k = Math.max(1, Math.ceil(monthsFromAnchor / step))

  // 答案至多在首个对齐序列月或再下一格：对齐月的钳制日若不晚于 mustExceed，
  // 下一格序列月整月晚于锚点月（mustExceed 就在锚点月里），必然晚于 mustExceed。
  // 但极端 INTERVAL（导入的备份可带任意数字）或贴近 JS Date 上限的锚点会把
  // new Date 推出合法范围，candidate 变成 Invalid Date，两个比较恒为 false，
  // 无上限循环就永远不返回。显式判 NaN 并给一道远大于真实用量的迭代上限。
  for (let guard = 0; guard < 1200; guard += 1) {
    const total = anchorDate.getFullYear() * 12 + anchorDate.getMonth() + k * step
    const year = Math.floor(total / 12)
    const month = total % 12

    const lastDay = new Date(year, month + 1, 0).getDate()
    const candidate = new Date(
      year,
      month,
      Math.min(day, lastDay),
      hours,
      minutes,
      seconds,
      milliseconds
    )
    const candidateMs = candidate.getTime()
    if (!Number.isFinite(candidateMs)) return null

    if (candidateMs > anchorDate.getTime() && candidateMs > mustExceed.getTime()) {
      return candidate
    }

    k += 1
  }
  return null
}

// now 可注入（默认取当前时刻）：真值表用固定时钟钉死逾期多年的场景。
// anchor='completion' 时以完成时刻为序列锚点（取到分钟）：提前完成也从完成
// 那天重新起算，下一次严格晚于完成时刻；due 模式保持「下一次严格晚于 due
// 且晚于 now」的既有语义。
export function nextOccurrence(
  dueAt: string | null,
  ruleString: string | null,
  now: Date = new Date(),
  anchor: RecurrenceAnchor = 'due'
): Date | null {
  if (!dueAt || !ruleString) return null

  const due = new Date(dueAt)
  if (Number.isNaN(due.getTime())) return null

  const completion = anchor === 'completion'
  const base = completion ? minuteFloor(now) : due

  // 月末语义统一（产品已拍板）：只含 FREQ[+INTERVAL] 的 MONTHLY 规则——预设
  // 「每月」与自定义编辑器能产出的全部月频形态——一律走钳制路径，把 29–31 日
  // 钳到短月最后一天而不是整月跳过。用户从「每月」切到「每 2 月」不会再遭遇
  // 不同的月末行为。含 BYMONTHDAY/BYSETPOS 等复杂子句（或子句乱序）的
  // MONTHLY 规则不匹配此形态，仍走下方 rrule 路径：钳制算法表达不了这些
  // 子句，自定义编辑器也不支持它们。DAILY/WEEKLY/YEARLY 保持 rrule 不变。
  const monthly = /^FREQ=MONTHLY(?:;INTERVAL=(\d+))?$/i.exec(ruleString)
  if (monthly) {
    const interval = monthly[1] ? parseInt(monthly[1], 10) : 1
    return completion
      ? monthlySequence(base, interval, base)
      : monthlySequence(due, interval, now.getTime() > due.getTime() ? now : due)
  }

  try {
    const options = RRule.parseString(ruleString)
    const wallStart = toWallTime(base)
    options.dtstart = wallStart
    const rule = new RRule(options)

    // 锚点：完成日模式从完成时刻起算；到期日模式取 due 与 now 在墙钟空间的
    // 较晚者——下一次实例必须严格晚于 due（完成当前实例不会再生成它自己），
    // 也必须晚于 now。rule.after 直接跳到锚点之后的第一个候选，不再从 due
    // 起逐个迭代逾期区间——每天重复逾期三年（>1000 天）也不会断链。
    const nowWall = toWallTime(now)
    const anchorWall = completion
      ? wallStart
      : nowWall.getTime() > wallStart.getTime()
        ? nowWall
        : wallStart
    let nextWall = rule.after(anchorWall, false)

    // 墙钟 → 真实瞬间的回读在 DST 回拨时可能落在 now 之前（同一墙钟小时
    // 出现两次，fromWallTime 取较早的一次），此时沿规则再推进一格。
    // 上限只覆盖 DST 歧义（至多一两步），与逾期时长完全无关。
    for (let i = 0; nextWall && i < 3; i += 1) {
      const next = fromWallTime(nextWall)
      if (next.getTime() > now.getTime()) return next
      nextWall = rule.after(nextWall, false)
    }

    return null
  } catch {
    return null
  }
}

// 自定义重复编辑器的结构化表示：频率 + 间隔 + （周频率的）星期集合。
export type CustomRecurrence = {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  interval: number
  weekdays: string[]
}

const WEEKDAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

// 把简单 RRULE 解析成结构化形式供编辑器回显；含 BYMONTHDAY/BYSETPOS 等复杂子句
// 或 COUNT/UNTIL 的规则返回 null（编辑器不支持，仍按「自定义」只读展示）。
export function parseCustomRecurrence(rule: string | null): CustomRecurrence | null {
  if (!rule) return null
  const freqMatch = /(?:^|;)FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(?:;|$)/.exec(rule)
  if (!freqMatch) return null
  if (/(?:^|;)(BYMONTHDAY|BYMONTH|BYSETPOS|BYYEARDAY|BYWEEKNO|COUNT|UNTIL)=/i.test(rule)) return null

  const intervalMatch = /(?:^|;)INTERVAL=(\d+)(?:;|$)/.exec(rule)
  const interval = intervalMatch ? Math.min(99, Math.max(1, parseInt(intervalMatch[1], 10))) : 1
  const bydayMatch = /(?:^|;)BYDAY=([A-Z,]+)(?:;|$)/.exec(rule)
  const weekdays = bydayMatch
    ? bydayMatch[1].split(',').filter((day) => WEEKDAY_CODES.includes(day))
    : []

  return { freq: freqMatch[1] as CustomRecurrence['freq'], interval, weekdays }
}

// 由结构化形式构建 RRULE：间隔为 1 时省略 INTERVAL（与预设同形），周频率选了星期才加 BYDAY。
export function buildCustomRecurrence(custom: CustomRecurrence): string {
  let rule = `FREQ=${custom.freq}`
  if (custom.interval > 1) rule += `;INTERVAL=${custom.interval}`
  if (custom.freq === 'WEEKLY' && custom.weekdays.length > 0) {
    const ordered = WEEKDAY_CODES.filter((day) => custom.weekdays.includes(day))
    rule += `;BYDAY=${ordered.join(',')}`
  }
  return rule
}