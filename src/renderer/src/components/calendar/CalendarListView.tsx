import { useMemo, useState, type ReactElement } from 'react'
import { AnimatePresence } from 'motion/react'
import { ChevronRight } from '../Icon'
import type { Task } from '@shared/types'
import type { CalendarOccurrence } from '@shared/calendarEvents'
import { dayKey } from '../../lib/dateTime'
import { useT, useLocale } from '../../stores/useLocaleStore'
import { buildListGroups, dayGroupLabel } from './grouping'
import { TaskItem } from '../TaskItem'

// 日历列表视图（日历套件 P1.2）：按日分组的议程。已过期/今天/明天/周几相对
// 标签 + 无日期分区——无日期任务不再像月格那样被排除。行复用主列表的
// TaskItem（勾选/详情/删除/元信息全套行为一致）；已完成区默认折叠，
// 折叠开关与 TaskView 的区头同款（组件只挂在列表模式，切走即重置）。
// 订阅日历事件以只读行跟在同日的任务后面，不参与勾选/详情/计数。
export function CalendarListView({
  tasks,
  events,
  now
}: {
  tasks: Task[]
  events: CalendarOccurrence[]
  now: Date
}) {
  const t = useT()
  const locale = useLocale()
  const [completedExpanded, setCompletedExpanded] = useState(false)

  const labels = useMemo(
    () => ({
      overdue: t('calendar.group.overdue'),
      noDate: t('calendar.group.noDate'),
      today: t('calendar.today'),
      tomorrow: t('calendar.tomorrow')
    }),
    [t]
  )

  const { groups, completed } = useMemo(() => {
    const active = tasks.filter((task) => !task.completed)
    return {
      groups: buildListGroups(active, now, locale, labels),
      completed: tasks.filter((task) => task.completed)
    }
  }, [tasks, now, locale, labels])

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarOccurrence[]>()
    for (const event of events) {
      const key = dayKey(new Date(event.startAt))
      const list = map.get(key) ?? []
      list.push(event)
      map.set(key, list)
    }
    return map
  }, [events])

  // 只有事件、没有任务的日子：日程也要能把订阅内容列出来。
  const eventOnlyGroups = useMemo(() => {
    const taskKeys = new Set(groups.map((group) => group.key))
    const result: Array<{ key: string; label: string; events: CalendarOccurrence[] }> = []
    for (const [key, list] of eventsByDay) {
      if (taskKeys.has(key)) continue
      const day = new Date(list[0].startAt)
      result.push({ key, label: dayGroupLabel(day, now, locale, labels), events: list })
    }
    return result.sort((a, b) => a.events[0].startAt.localeCompare(b.events[0].startAt))
  }, [eventsByDay, groups, now, locale, labels])

  const formatTime = (iso: string): string => {
    const date = new Date(iso)
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  }

  const renderEvent = (event: CalendarOccurrence): ReactElement => (
    <div className="calendar-event-row" key={event.key} data-calendar-event-row={event.eventId}>
      <span className="calendar-event-time">
        {event.allDay ? t('calendar.eventAllDay') : formatTime(event.startAt)}
      </span>
      <span
        className="calendar-event-dot"
        style={{ background: event.color }}
        aria-hidden="true"
      />
      <span className="calendar-event-title">{event.summary}</span>
      <span className="calendar-event-source">{event.sourceName}</span>
    </div>
  )

  if (groups.length === 0 && completed.length === 0 && eventOnlyGroups.length === 0) {
    return (
      <div className="calendar-empty" data-calendar-list-empty>
        <div className="calendar-empty-title">{t('calendar.empty.list.title')}</div>
        <div className="calendar-empty-desc">{t('calendar.empty.list.desc')}</div>
      </div>
    )
  }

  return (
    <div className="calendar-list" data-calendar-list>
      {groups.map((group) => {
        const dayEvents = group.day ? (eventsByDay.get(group.key) ?? []) : []
        return (
          <section key={group.key} className="calendar-list-group">
            <div className="calendar-list-head">
              <span className={group.key === 'overdue' ? 'is-overdue' : ''}>{group.label}</span>
              <span className="section-count">{group.tasks.length + dayEvents.length}</span>
            </div>
            <div className="task-list">
              <AnimatePresence initial={false}>
                {group.tasks.map((task) => (
                  <TaskItem key={task.id} task={task} />
                ))}
              </AnimatePresence>
              {dayEvents.map(renderEvent)}
            </div>
          </section>
        )
      })}

      {eventOnlyGroups.map((group) => (
        <section key={`event-${group.key}`} className="calendar-list-group">
          <div className="calendar-list-head">
            <span>{group.label}</span>
            <span className="section-count">{group.events.length}</span>
          </div>
          <div className="task-list">{group.events.map(renderEvent)}</div>
        </section>
      ))}

      {completed.length > 0 && (
        <section className="calendar-list-group completed-section">
          <button
            type="button"
            className="section-label completed-toggle"
            aria-expanded={completedExpanded}
            aria-controls="calendar-completed-list"
            onClick={() => setCompletedExpanded((value) => !value)}
          >
            <ChevronRight size={12} className="completed-chevron" aria-hidden="true" />
            <span className="completed-toggle-label">
              {t('views.completedToggle', { count: completed.length })}
            </span>
          </button>
          <div className="task-list" id="calendar-completed-list" hidden={!completedExpanded}>
            {completedExpanded && (
              <AnimatePresence initial={false}>
                {completed.map((task) => (
                  <TaskItem key={task.id} task={task} />
                ))}
              </AnimatePresence>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
