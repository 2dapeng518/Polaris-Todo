// ICS 导入：把 RFC 5545 日历文本解析成只读事件。纯函数，无 DOM / Node 依赖，
// 供主进程（订阅拉取 / 本地文件导入）与 verify:pure / harness 断言共用。
// 首版范围：VEVENT（不含 VTODO / VJOURNAL），支持 DTSTART / DTEND / SUMMARY /
// DESCRIPTION / LOCATION / UID / RRULE / STATUS；RECURRENCE-ID 例外实例与
// DURATION 暂不支持（计入 skipped / warnings，不静默吞）。
import { RRule } from 'rrule'

export type ParsedIcsEvent = {
  uid: string
  summary: string
  description: string | null
  location: string | null
  /** ISO UTC；全天事件按本地零点记录（展示时忽略钟点）。 */
  startAt: string | null
  endAt: string | null
  allDay: boolean
  /** 原始 RRULE 字符串（仅保留 rrule 库能解析的形态）。 */
  rrule: string | null
}

export type IcsParseResult = {
  events: ParsedIcsEvent[]
  skipped: number
  warnings: string[]
}

/** 单次解析的硬上限：订阅源是外部内容，超大文件直接拒绝而不是拖垮主进程。 */
export const ICS_MAX_BYTES = 10 * 1024 * 1024
export const ICS_MAX_EVENTS = 5000

type Property = {
  name: string
  params: Map<string, string>
  value: string
}

/** 行折叠（RFC 5545 §3.1）：以空格或 tab 开头的行接回上一行，去掉首个空白。 */
function unfoldLines(text: string): string[] {
  const raw = text.split(/\r\n|\n|\r/)
  const lines: string[] = []
  for (const line of raw) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1)
    } else {
      lines.push(line)
    }
  }
  return lines
}

/** 拆 `NAME;PARAM=VAL;...:VALUE`：冒号取第一个不在双引号内的，参数值去引号。 */
function splitProperty(line: string): Property | null {
  let colon = -1
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"') quoted = !quoted
    else if (ch === ':' && !quoted) {
      colon = i
      break
    }
  }
  if (colon <= 0) return null

  const head = line.slice(0, colon)
  const value = line.slice(colon + 1)
  const parts = head.split(';')
  const name = parts[0].trim().toUpperCase()
  if (!name) return null

  const params = new Map<string, string>()
  for (let i = 1; i < parts.length; i += 1) {
    const eq = parts[i].indexOf('=')
    if (eq <= 0) continue
    const key = parts[i].slice(0, eq).trim().toUpperCase()
    let paramValue = parts[i].slice(eq + 1).trim()
    if (paramValue.startsWith('"') && paramValue.endsWith('"')) {
      paramValue = paramValue.slice(1, -1)
    }
    params.set(key, paramValue)
  }
  return { name, params, value }
}

/** RFC 5545 TEXT 反转义：\\ \; \, \n / \N。 */
function unescapeText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_match, ch: string) => {
    if (ch === 'n' || ch === 'N') return '\n'
    return ch
  })
}

const DATE_RE = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/

// 墙钟 + IANA 时区 → UTC 瞬间：用 Intl 的时区格式化反推偏移，迭代两次覆盖
// 夏令时边界（同 recurrence.ts 的墙钟约定，事件重复展开也按本地墙钟走）。
function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): Date | null {
  const target = Date.UTC(year, month - 1, day, hour, minute, second)
  let utc = target
  let formatter: Intl.DateTimeFormat
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  } catch {
    return null
  }

  for (let i = 0; i < 3; i += 1) {
    const parts = formatter.formatToParts(new Date(utc))
    const read = (type: string): number => {
      const part = parts.find((candidate) => candidate.type === type)
      return part ? Number.parseInt(part.value, 10) : NaN
    }
    const wall = Date.UTC(
      read('year'),
      read('month') - 1,
      read('day'),
      read('hour') % 24,
      read('minute'),
      read('second')
    )
    if (wall === target) return new Date(utc)
    utc -= wall - target
  }
  return Number.isFinite(utc) ? new Date(utc) : null
}

type ParsedDate = { date: Date; allDay: boolean }

// 支持三种形态：DATE（YYYYMMDD）、UTC（YYYYMMDDTHHMMSSZ）、
// 带 TZID 的墙钟、无 TZID 的浮动时间（按本机时区解释）。
function parseIcsDate(value: string, params: Map<string, string>): ParsedDate | null {
  const match = DATE_RE.exec(value.trim())
  if (!match) return null
  const year = Number.parseInt(match[1], 10)
  const month = Number.parseInt(match[2], 10)
  const day = Number.parseInt(match[3], 10)
  const allDay = match[4] === undefined

  if (allDay) {
    // 全天事件只关心日期：按本地零点记录，月格/日程按本地日键分组。
    const date = new Date(year, month - 1, day, 0, 0, 0, 0)
    return Number.isNaN(date.getTime()) ? null : { date, allDay: true }
  }

  const hour = Number.parseInt(match[4], 10)
  const minute = Number.parseInt(match[5], 10)
  const second = Number.parseInt(match[6], 10)
  const utc = match[7] === 'Z'
  const timeZone = params.get('TZID')

  if (utc) {
    const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second))
    return Number.isNaN(date.getTime()) ? null : { date, allDay: false }
  }
  if (timeZone) {
    const date = zonedWallTimeToUtc(year, month, day, hour, minute, second, timeZone)
    return date ? { date, allDay: false } : null
  }
  const date = new Date(year, month - 1, day, hour, minute, second)
  return Number.isNaN(date.getTime()) ? null : { date, allDay: false }
}

/** 解析一份 ICS 文本。非法行/缺字段计入 skipped，不让整份文件失败。 */
export function parseIcs(text: string): IcsParseResult {
  const warnings: string[] = []
  if (text.length > ICS_MAX_BYTES) {
    return { events: [], skipped: 0, warnings: ['文件超过 10 MB，已拒绝'] }
  }

  const lines = unfoldLines(text)
  const events: ParsedIcsEvent[] = []
  let skipped = 0
  let depth = 0
  let current: Map<string, Property> | null = null

  const finishEvent = (fields: Map<string, Property>): void => {
    if (events.length >= ICS_MAX_EVENTS) {
      skipped += 1
      return
    }
    const uid = fields.get('UID')?.value.trim()
    const summary = fields.get('SUMMARY') ? unescapeText(fields.get('SUMMARY')!.value).trim() : ''
    const status = fields.get('STATUS')?.value.trim().toUpperCase()
    if (!uid || !summary || status === 'CANCELLED') {
      skipped += 1
      return
    }
    if (fields.has('RECURRENCE-ID')) {
      // 重复实例的例外覆盖：首版不展开例外，跳过并计数。
      skipped += 1
      warnings.push(`${uid}: RECURRENCE-ID 例外实例暂不支持`)
      return
    }

    const startProp = fields.get('DTSTART')
    if (!startProp) {
      skipped += 1
      return
    }
    const start = parseIcsDate(startProp.value, startProp.params)
    if (!start) {
      skipped += 1
      warnings.push(`${uid}: DTSTART 无法解析`)
      return
    }

    const endProp = fields.get('DTEND')
    const end = endProp ? parseIcsDate(endProp.value, endProp.params) : null
    if (endProp && !end) warnings.push(`${uid}: DTEND 无法解析，已忽略`)
    if (fields.has('DURATION')) warnings.push(`${uid}: DURATION 暂不支持，已忽略`)

    let rrule: string | null = null
    const ruleProp = fields.get('RRULE')
    if (ruleProp) {
      try {
        RRule.parseString(ruleProp.value)
        rrule = ruleProp.value.trim()
      } catch {
        warnings.push(`${uid}: RRULE 无法解析，已按单次事件处理`)
      }
    }

    events.push({
      uid,
      summary,
      description: fields.get('DESCRIPTION') ? unescapeText(fields.get('DESCRIPTION')!.value) : null,
      location: fields.get('LOCATION') ? unescapeText(fields.get('LOCATION')!.value) : null,
      startAt: start.date.toISOString(),
      endAt: end && end.date.getTime() > start.date.getTime() ? end.date.toISOString() : null,
      allDay: start.allDay,
      rrule
    })
  }

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (/^BEGIN:VEVENT$/i.test(trimmed)) {
      depth += 1
      if (depth === 1) current = new Map()
      continue
    }
    if (/^END:VEVENT$/i.test(trimmed)) {
      if (depth === 1 && current) finishEvent(current)
      depth = Math.max(0, depth - 1)
      if (depth === 0) current = null
      continue
    }
    if (/^BEGIN:(VTODO|VJOURNAL|VFREEBUSY|VALARM)$/i.test(trimmed)) {
      // 其他组件整体跳过（VALARM 会嵌在 VEVENT 里，靠 depth 忽略它的字段）。
      depth += 1
      continue
    }
    if (/^END:(VTODO|VJOURNAL|VFREEBUSY|VALARM)$/i.test(trimmed)) {
      depth = Math.max(0, depth - 1)
      continue
    }
    if (depth !== 1 || !current) continue

    const property = splitProperty(line)
    if (!property) continue
    // 同名属性（如多个 ATTENDEE）只保留第一个：首版不消费多值字段。
    if (!current.has(property.name)) current.set(property.name, property)
  }

  events.sort((a, b) => {
    const aMs = a.startAt ? Date.parse(a.startAt) : 0
    const bMs = b.startAt ? Date.parse(b.startAt) : 0
    return aMs - bMs
  })
  return { events, skipped, warnings }
}
