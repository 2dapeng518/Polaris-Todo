import { memo, useRef } from 'react'
import { motion } from 'motion/react'
import { Bell, Check, ListChecks, Paperclip, Repeat2, Trash2 } from './Icon'
import { PriorityFlag } from './PriorityFlag'
import type { Task } from '@shared/types'
import { recurrenceLabel } from '@shared/recurrence'
import { useTaskStore } from '../stores/useTaskStore'
import { useSelectionStore } from '../stores/useSelectionStore'
import { formatCompletedAt, formatDue, isOverdue } from '../lib/dates'
import { useLongPressSelect } from '../lib/useLongPressSelect'
import { useLocale, useT } from '../stores/useLocaleStore'
import { reminderSummary } from './detail/summary'

// memo：列表里任何一行的乐观更新都会替换 tasks 数组，但 store 只替换被改的
// 那个任务对象，其余行引用不变——memo 让无关行跳过重渲染。
// 唯一 prop 是 task 对象；行内回调不进 props，无需 useCallback。
export const TaskItem = memo(function TaskItem({ task }: { task: Task }) {
  const t = useT()
  const locale = useLocale()
  const toggleTask = useTaskStore((state) => state.toggleTask)
  const removeTask = useTaskStore((state) => state.removeTask)
  const selectTask = useTaskStore((state) => state.selectTask)
  // 布尔 selector：订阅 selectedTaskId 整值会让每次选中切换重渲染所有行；
  // 只有「本行是否被选中」翻转的那两行需要重渲染。
  const selected = useTaskStore((state) => state.selectedTaskId === task.id)
  // 多选态：actives 订阅布尔，只有翻转的行重渲染。
  const selecting = useSelectionStore((state) => state.active)
  const isSelected = useSelectionStore((state) => state.selectedIds.has(task.id))
  const toggleSelection = useSelectionStore((state) => state.toggle)
  const selectRange = useSelectionStore((state) => state.selectRange)
  // 长按约半秒进入多选并选中本行（触摸屏/鼠标通用）；已选中则保持不动。
  const longPress = useLongPressSelect(() => {
    const selection = useSelectionStore.getState()
    if (selection.active && selection.selectedIds.has(task.id)) return
    selection.toggle(task.id)
  })
  // 只取本行需要的项目对象：订阅整个 projects 数组会让项目编辑波及每一行。
  const project = useTaskStore((state) =>
    task.projectId ? state.projects.find((candidate) => candidate.id === task.projectId) : undefined
  )
  const overdue = !task.completed && isOverdue(task.dueAt, task.allDay)
  const rowRef = useRef<HTMLDivElement | null>(null)

  const handleDelete = async () => {
    const row = rowRef.current
    const sibling = row?.nextElementSibling ?? row?.previousElementSibling
    const target = sibling?.querySelector<HTMLElement>('.task-open')

    await removeTask(task.id)
    requestAnimationFrame(() => {
      // 落点兜底链：邻行 → 快速添加框 → 主区域。已完成视图不挂快速添加，
      // 展开态删掉最后一条已完成行时整区卸载，没有 .main 兜底焦点会丢到 body。
      const fallback =
        document.querySelector<HTMLElement>('.quick-add input') ??
        document.querySelector<HTMLElement>('.main')
      ;(target ?? fallback)?.focus()
    })
  }

  return (
    <motion.div
      ref={rowRef}
      data-task-id={task.id}
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -10 }}
      transition={{ type: 'spring', stiffness: 420, damping: 40 }}
      className={`task-item ${task.completed ? 'done' : ''} ${selected ? 'selected' : ''} ${selecting ? 'is-selecting' : ''} ${isSelected ? 'is-selected' : ''}`}
    >
      <button
        className={`task-check ${selecting ? 'is-select' : ''} ${selecting && isSelected ? 'is-checked' : ''} ${task.completed ? 'done' : ''}`}
        onClick={() => {
          if (selecting) toggleSelection(task.id)
          else void toggleTask(task.id)
        }}
        aria-label={
          selecting
            ? isSelected
              ? t('views.item.deselect')
              : t('views.item.select')
            : task.completed
              ? t('views.item.markIncomplete')
              : t('views.item.markComplete')
        }
        aria-pressed={selecting ? isSelected : task.completed}
      >
        {/* 对勾是自绘描边（见 Icon.tsx），保留 check-draw 入场动画；
            其余图标使用 Phosphor 的 weight，不再靠 strokeWidth。 */}
        {(selecting ? isSelected : task.completed) && (
          <Check
            size={12}
            aria-hidden="true"
            style={{ stroke: 'var(--check-mark)' }}
          />
        )}
      </button>

      <button
        type="button"
        className="task-content task-open"
        onPointerDown={longPress.onPointerDown}
        onPointerMove={longPress.onPointerMove}
        onPointerUp={longPress.onPointerUp}
        onPointerCancel={longPress.onPointerCancel}
        onPointerLeave={longPress.onPointerLeave}
        onClick={(event) => {
          // 长按进入多选后，松手产生的这次 click 不再当作普通点击。
          if (longPress.consumeClick(event)) return
          // 多选：Shift 选范围、Ctrl/Cmd 切换单条；激活后普通点击也是切换。
          if (event.shiftKey) {
            event.preventDefault()
            selectRange(task.id)
            return
          }
          if (event.ctrlKey || event.metaKey) {
            event.preventDefault()
            toggleSelection(task.id)
            return
          }
          if (selecting) {
            toggleSelection(task.id)
            return
          }
          void selectTask(task.id)
        }}
      >
        <span className="task-title" title={task.title}>{task.title}</span>
        <span className="task-meta">
          {task.completed && task.completedAt && (
            <span className="meta-completed meta-time" title={t('views.item.completedAtTitle')}>
              <Check size={10} strokeWidth={1.8} className="meta-completed-icon" aria-hidden="true" />
              {t('views.item.completedAt', { time: formatCompletedAt(task.completedAt, locale) })}
            </span>
          )}
          {task.dueAt && (
            <span className={`meta-time ${overdue ? 'meta-overdue' : ''}`}>
              {formatDue(task.dueAt, locale, {
                timeExplicit: !task.allDay,
                markOverdue: !task.completed && !task.allDay
              })}
            </span>
          )}
          {/* 已完成任务不会再触发提醒，这一行只会在已完成区里制造「还会响」的错觉。
              未完成时用相对截止的提前量（提前 10 分钟 / 截止时），而不是把第二个
              绝对时钟并排放在截止时间旁边；绝对时刻留在 title 里备查。 */}
          {!task.completed && task.remindAt && (
            <span
              className="meta-reminder meta-time"
              title={`${t('views.item.reminderTitle')} · ${formatDue(task.remindAt, locale, { markOverdue: false })}`}
            >
              <Bell
                size={10}
                strokeWidth={1.8}
                className="meta-reminder-icon"
                aria-hidden="true"
              />
              {reminderSummary(task, t, locale)}
            </span>
          )}
          {project && (
            <span className="meta-project">
              <span className="meta-dot" style={{ background: project.color }} />
              {project.name}
            </span>
          )}
          {task.tags.length > 0 && (
            <span className="meta-tags" aria-label={t('views.item.tags', { tags: task.tags.map((tag) => tag.name).join(locale === 'en' ? ', ' : '、') })}>
              {task.tags.slice(0, 3).map((tag) => (
                <span key={tag.id} className="meta-tag" data-tag-name={tag.name}>
                  #{tag.name}
                </span>
              ))}
              {task.tags.length > 3 && (
                <span
                  className="meta-tag meta-tag-more"
                  title={task.tags.slice(3).map((tag) => `#${tag.name}`).join(' ')}
                >
                  +{task.tags.length - 3}
                </span>
              )}
            </span>
          )}
          {task.recurrenceRule && (
            <span className="meta-recurrence" title={t('views.item.recurrence', { label: recurrenceLabel(task.recurrenceRule, locale) })}>
              <Repeat2 size={10} strokeWidth={1.8} aria-hidden="true" />
              {recurrenceLabel(task.recurrenceRule, locale)}
            </span>
          )}
          {task.subtaskTotal > 0 && (
            <span
              className="meta-subtasks"
              data-subtask-badge
              title={t('views.item.checklist', { done: task.subtaskDone, total: task.subtaskTotal })}
            >
              <ListChecks size={10} strokeWidth={1.8} aria-hidden="true" />
              {task.subtaskDone}/{task.subtaskTotal}
            </span>
          )}
          {task.attachmentCount > 0 && (
            <span
              className="meta-attachments"
              data-attachment-badge
              title={t('views.item.attachments', { count: task.attachmentCount })}
              aria-label={t('views.item.attachments', { count: task.attachmentCount })}
            >
              <Paperclip size={10} strokeWidth={1.8} aria-hidden="true" />
              {task.attachmentCount}
            </span>
          )}
          {task.priority >= 2 && (
            <span className="meta-priority" data-priority={task.priority}>
              <PriorityFlag priority={task.priority} size={10} />
              {task.priority === 3 ? t('views.item.high') : t('views.item.medium')}
            </span>
          )}
        </span>
      </button>

      <button
        className="task-delete"
        onClick={() => void handleDelete()}
        aria-label={t('views.item.delete')}
      >
        <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
      </button>
    </motion.div>
  )
})