// 只读订阅事件的展开：把日历事件（含 RRULE）展开成某一时间窗内的实例，
// 供日历月格 / 日程 / 时间轴渲染。纯函数，不碰 store / DOM。
// 重复按本地墙钟展开（与任务重复同一套约定）：北京时间每周三 20:00 的课，
// 在别的时区不会漂成周四。
import { RRule } from 'rrule'
import type { CalendarEvent, CalendarSource } from './types'

export type CalendarOccurrence = {
  /** 稳定 key：事件 id + 实例开始时刻；同一实例跨渲染不变。 */
  key: string
  eventId: string
  sourceId: string
  sourceName: string
  summary: string
  description: string | null
  location: string | null
  startAt: string
  endAt: string
  allDay: boolean
  color: string
}

// 展开上限：订阅源可能带高频 RRULE（每小时/每天），单窗口最多取这么多实例，
// 超出直接截断而不是把渲染拖死。
const MAX_INSTANCES_PER_EVENT = 400
const MAX_INSTANCES_TOTAL = 3000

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

function occurrenceOf(
  event: CalendarEvent,
  source: CalendarSource | undefined,
  start: Date,
  durationMs: number
): CalendarOccurrence {
  return {
    key: `${event.id}:${start.toISOString()}`,
    eventId: event.id,
    sourceId: event.sourceId,
    sourceName: source?.name ?? '',
    summary: event.summary,
    description: event.description,
    location: event.location,
    startAt: start.toISOString(),
    endAt: new Date(start.getTime() + durationMs).toISOString(),
    allDay: event.allDay,
    color: source?.color ?? '#5EEAD4'
  }
}

/**
 * 展开 [rangeStart, rangeEnd) 内的实例；无 RRULE 的事件按单次事件处理。
 * 事件时长为 0（没有 DTEND）时仍会出现在起始日。
 */
export function expandCalendarEvents(
  events: CalendarEvent[],
  sources: CalendarSource[],
  rangeStart: Date,
  rangeEnd: Date
): CalendarOccurrence[] {
  const sourceById = new Map(sources.map((source) => [source.id, source]))
  const out: CalendarOccurrence[] = []
  const rangeStartMs = rangeStart.getTime()
  const rangeEndMs = rangeEnd.getTime()

  for (const event of events) {
    if (!event.startAt) continue
    const start = new Date(event.startAt)
    if (Number.isNaN(start.getTime())) continue
    const end = event.endAt ? new Date(event.endAt) : null
    const durationMs =
      end && !Number.isNaN(end.getTime()) && end.getTime() > start.getTime()
        ? end.getTime() - start.getTime()
        : 0
    const source = sourceById.get(event.sourceId)

    if (!event.rrule) {
      const endMs = start.getTime() + durationMs
      if (start.getTime() < rangeEndMs && endMs >= rangeStartMs) {
        out.push(occurrenceOf(event, source, start, durationMs))
        if (out.length >= MAX_INSTANCES_TOTAL) return out
      }
      continue
    }

    try {
      const options = RRule.parseString(event.rrule)
      options.dtstart = toWallTime(start)
      const rule = new RRule(options)
      const wallInstances = rule.between(toWallTime(rangeStart), toWallTime(rangeEnd), true)
      for (let i = 0; i < wallInstances.length && i < MAX_INSTANCES_PER_EVENT; i += 1) {
        const instanceStart = fromWallTime(wallInstances[i])
        out.push(occurrenceOf(event, source, instanceStart, durationMs))
        if (out.length >= MAX_INSTANCES_TOTAL) return out
      }
    } catch {
      // 规则坏掉：回退成单次事件，至少让这一条可见。
      if (start.getTime() < rangeEndMs) out.push(occurrenceOf(event, source, start, durationMs))
      if (out.length >= MAX_INSTANCES_TOTAL) return out
    }
  }

  return out.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
}
