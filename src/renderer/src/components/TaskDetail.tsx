import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject
} from 'react'
import {
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  Paperclip,
  Repeat2,
    Trash2,
  X
} from './Icon'
import type { Task } from '@shared/types'
import { nextOccurrence, recurrenceLabel } from '@shared/recurrence'
import { useTaskStore } from '../stores/useTaskStore'
import { formatCompletedAt, formatDue, isOverdue } from '../lib/dates'
import { useAnchoredPopover } from '../lib/useAnchoredPopover'
import { useAutoGrow } from '../lib/useAutoGrow'
import { useFocusTrap } from '../lib/useFocusTrap'
import { useMediaQuery } from '../lib/useMediaQuery'
import { setTaskSelectGuard } from '../lib/taskSelectGuard'
import { useTaskDraft } from '../lib/useTaskDraft'
import { useLocale, useT } from '../stores/useLocaleStore'
import type { MessageKey } from '@shared/i18n'
import { SubtaskList } from './SubtaskList'
import { AttachmentSection, type AttachmentSectionHandle } from './detail/AttachmentSection'
import { DuePopover, DUE_ESTIMATED_HEIGHT } from './detail/DuePopover'
import { TimePopover, TIME_ESTIMATED_HEIGHT } from './detail/TimePopover'
import { ReminderPopover, REMINDER_ESTIMATED_HEIGHT } from './detail/ReminderPopover'
import { RepeatPopover, REPEAT_ESTIMATED_HEIGHT } from './detail/RepeatPopover'
import { NotesEditor } from './detail/NotesEditor'
import { ScheduleRow } from './detail/ScheduleRow'
import { TagEditor } from './detail/TagEditor'
import { defaultReminderAt, quickDuePreset } from './detail/presets'
import { PRIORITIES } from './PriorityFlag'
import {
  DETAIL_WIDTH_DEFAULT,
  DETAIL_WIDTH_MAX,
  DETAIL_WIDTH_MIN,
  useDetailWidthStore
} from '../stores/useDetailWidthStore'
import { popoverLabel, priorityLabel, relativeTime, reminderSummary, timeSummary } from './detail/summary'
import type { ScheduleKind, TaskPatch } from './detail/types'

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export function TaskDetail() {
  const t = useT()
  const selectedTaskId = useTaskStore((state) => state.selectedTaskId)
  // 单任务 selector：订阅整个 tasks 数组会让任何一行的变动都重渲染详情面板；
  // find 返回的是数组里的同一个对象引用，无关行变化时 selector 结果稳定。
  const task = useTaskStore(
    (state) => state.tasks.find((candidate) => candidate.id === state.selectedTaskId) ?? null
  )
  const selectTask = useTaskStore((state) => state.selectTask)
  const paletteOpen = useTaskStore((state) => state.paletteOpen)
  const wide = useMediaQuery('(min-width: 1180px)')
  const paneRef = useRef<HTMLElement | null>(null)
  const titleRef = useRef<HTMLTextAreaElement | null>(null)
  const closeRef = useRef<() => void>(() => {})
  // 关闭时把最后一条任务多留一拍：宽屏列从 360 收到 0 的同时，面板本身
  // 固定 360 宽滑出窗口。否则面板瞬间消失、列表独自滑过来，边缘是突断的。
  const [leavingTask, setLeavingTask] = useState<Task | null>(null)
  const lastTaskRef = useRef<Task | null>(null)
  // 宽屏详情栏宽度：拖动左缘改写，双击回默认。拖动期只改内存，松手才落盘。
  const detailWidth = useDetailWidthStore((state) => state.width)
  const setDetailWidth = useDetailWidthStore((state) => state.setWidth)
  const resizingRef = useRef(false)

  useFocusTrap(paneRef, !wide && Boolean(task) && !paletteOpen, titleRef)

  useEffect(() => {
    if (paletteOpen && selectedTaskId) selectTask(null)
  }, [paletteOpen, selectedTaskId, selectTask])

  useEffect(() => {
    if (task) {
      lastTaskRef.current = task
      setLeavingTask(null)
      return
    }
    const last = lastTaskRef.current
    if (!last) return
    // 任务已经不在列表里（被删掉或被新视图筛掉）：没有面板可滑出，立即卸载。
    // 否则过期面板会多在 DOM 里留一拍，自动化/读屏都会把它当成当前面板。
    if (!useTaskStore.getState().tasks.some((item) => item.id === last.id)) {
      setLeavingTask(null)
      return
    }
    setLeavingTask(last)
    // 与 .app-body 的列过渡同寿：220ms 过渡 + 一帧余量。改动画时长时同步这里。
    const timer = window.setTimeout(() => setLeavingTask(null), 240)
    return () => window.clearTimeout(timer)
  }, [task])

  // 拖动中详情被 Esc/切视图/窗口跨过断点收起时，handle 会先卸载，
  // pointerup 不再回到它身上；这里兜底释放全局拖动锁。
  useEffect(() => {
    if (wide && task) return
    resizingRef.current = false
    document.body.classList.remove('is-resizing')
  }, [wide, task?.id])

  useEffect(() => () => {
    resizingRef.current = false
    document.body.classList.remove('is-resizing')
  }, [])

  // 拖动条只改内存宽度；pointerCapture 保证指针移出 handle 也不断流。
  const startResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!wide) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    resizingRef.current = true
    document.body.classList.add('is-resizing')
  }

  const moveResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!resizingRef.current) return
    // 面板贴右缘：视口右侧到指针的距离就是面板宽度。
    setDetailWidth(window.innerWidth - event.clientX, false)
  }

  const endResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!resizingRef.current) return
    resizingRef.current = false
    document.body.classList.remove('is-resizing')
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    // 松手时把内存值落盘；拖动过程不写 localStorage。
    setDetailWidth(useDetailWidthStore.getState().width)
  }

  // 键盘可达：←/→ 每次 16px，Home/End 到两端，双击回默认。当前值先按
  // 视口夹一次：窗口变窄后 store 里可能还是更宽的偏好，键盘必须从屏幕上
  // 实际看到的宽度开始增减，不能第一下反而把偏好写成夹取值。
  const onResizeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const max = Math.max(
      DETAIL_WIDTH_MIN,
      Math.min(DETAIL_WIDTH_MAX, window.innerWidth - 640)
    )
    const current = Math.min(detailWidth, max)
    let next: number | null = null
    if (event.key === 'ArrowLeft') next = current + 16
    else if (event.key === 'ArrowRight') next = current - 16
    else if (event.key === 'Home') next = DETAIL_WIDTH_MIN
    else if (event.key === 'End') next = max
    if (next === null || next === current) return
    event.preventDefault()
    setDetailWidth(next)
  }

  const leaving = wide && !task && Boolean(leavingTask)
  const shownTask = task ?? (leaving ? leavingTask : null)
  if (!shownTask) return null

  return (
    <>
      {!wide && task && (
        <div
          className="detail-scrim"
          aria-hidden="true"
          onClick={() => closeRef.current()}
        />
      )}
      <aside
        ref={paneRef}
        className={`detail-pane ${wide ? 'detail-pane-wide' : 'detail-pane-overlay'} ${leaving ? 'is-leaving' : ''}`}
        tabIndex={-1}
        role={wide ? 'region' : 'dialog'}
        aria-modal={wide ? undefined : true}
        aria-labelledby="task-detail-heading"
        aria-hidden={leaving || undefined}
        inert={leaving || undefined}
      >
        {wide && task && (
          <div
            className="detail-resize"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('detail.resizePanel')}
            aria-valuenow={detailWidth}
            aria-valuemin={DETAIL_WIDTH_MIN}
            aria-valuemax={DETAIL_WIDTH_MAX}
            tabIndex={0}
            onPointerDown={startResize}
            onPointerMove={moveResize}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            onLostPointerCapture={endResize}
            onKeyDown={onResizeKeyDown}
            onDoubleClick={() => setDetailWidth(DETAIL_WIDTH_DEFAULT)}
          />
        )}
        <TaskDetailBody
          key={shownTask.id}
          task={shownTask}
          titleRef={titleRef}
          closeRef={closeRef}
          wide={wide}
        />
      </aside>
    </>
  )
}

type BodyProps = {
  task: Task
  titleRef: RefObject<HTMLTextAreaElement | null>
  closeRef: RefObject<() => void>
  /** 宽屏内联检查器不需要关闭按钮：点选其他任务、切视图或 Esc 都能收。 */
  wide: boolean
}

function TaskDetailBody({ task, titleRef, closeRef, wide }: BodyProps) {
  const t = useT()
  const locale = useLocale()
  const projects = useTaskStore((state) => state.projects)
  const selectTask = useTaskStore((state) => state.selectTask)
  const updateTask = useTaskStore((state) => state.updateTask)
    const removeTask = useTaskStore((state) => state.removeTask)
  const paletteOpen = useTaskStore((state) => state.paletteOpen)

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  // 弹层状态只存 kind；定位交给 useAnchoredPopover。Effects below key on the
  // KIND, not any position object: repositioning must never re-arm the
  // initial-focus timer, or it would steal focus back from the minute field
  // or the confirm-clear cancel button.
  const [popoverKind, setPopoverKind] = useState<ScheduleKind | null>(null)
    // 沉浸书写：整窗放大正文，和详情栏共用同一份 notes 草稿。
  const [immersive, setImmersive] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const idleTimer = useRef<number | null>(null)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const flushedRef = useRef(false)
  const flushRef = useRef<() => Promise<boolean>>(async () => true)
  // 附件：添加入口（按钮/拖放/粘贴）都在附件区，拖放与粘贴由本组件统一监听
  // 详情面板，拖到标题、备注或空白处都能加。
  const attachmentRef = useRef<AttachmentSectionHandle | null>(null)
  const [dropActive, setDropActive] = useState(false)
  const dragDepth = useRef(0)

  const project = task.projectId
    ? projects.find((candidate) => candidate.id === task.projectId)
    : undefined
  const nextRecurrence = task.recurrenceRule
    ? nextOccurrence(task.dueAt, task.recurrenceRule, new Date(), task.recurrenceAnchor)
    : null

  const markSaved = useCallback(() => {
    setSaveStatus('saved')
    if (idleTimer.current !== null) window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => setSaveStatus('idle'), 1600)
  }, [])

  const persist = useCallback(
    (patch: TaskPatch): Promise<boolean> => {
      const run = saveQueue.current.then(async () => {
        setSaveStatus('saving')
        try {
          await updateTask(task.id, patch)
          markSaved()
          return true
        } catch (error) {
          console.error('Failed to update task:', error)
          setSaveStatus('error')
          return false
        }
      })
      saveQueue.current = run.then(() => undefined)
      return run
    },
    [markSaved, task.id, updateTask]
  )

  // 草稿 + dirty + 防抖 + 外部同步都在 useTaskDraft 里：只有用户编辑才写回，
  // 外部修改（MCP 写入/备份导入/focus 重载）不再被旧草稿回声覆盖。
  const {
    title,
    notes,
    changeTitle,
    changeNotes,
    setTitleComposing,
    setNotesComposing,
    flushAll
  } = useTaskDraft({ title: task.title, notes: task.notes, persist })

  useEffect(() => {
    flushRef.current = flushAll
  }, [flushAll])

  // 点左侧另一条任务前先 flush；写失败时 store 会取消切换，详情留在原任务，
  // 头部「保存失败 / 重试」仍可点。注册稳定包装，内部始终调用最新 flush。
  useEffect(() => {
    setTaskSelectGuard(() => flushRef.current())
    return () => setTaskSelectGuard(null)
  }, [])

  useEffect(() => {
    return () => {
      if (idleTimer.current !== null) window.clearTimeout(idleTimer.current)
      if (!flushedRef.current) void flushRef.current()
    }
  }, [])

  // 标题上限三行（88px ≈ 24px × 1.2 × 3）。正文是固定下限的富文本区，
// 超出后自己滚动；宽度变化由编辑器的 pre-wrap 自然重排。
  useAutoGrow(titleRef, title, 88)

  const close = useCallback(async () => {
    const ok = await flushAll()
    if (!ok) return

    flushedRef.current = true
    const taskId = task.id
    selectTask(null)
    requestAnimationFrame(() => {
      // 完成任务后行会退进默认折叠的已完成区并卸载：查不到原行时退回
      // 快速添加输入框，再退回主区域，绝不能把焦点丢给 body。
      const row = document.querySelector<HTMLElement>(`[data-task-id="${taskId}"] .task-open`)
      const fallback =
        document.querySelector<HTMLElement>('.quick-add input') ??
        document.querySelector<HTMLElement>('.main')
      ;(row ?? fallback)?.focus()
    })
  }, [flushAll, selectTask, task.id])

  const enterImmersive = useCallback(() => {
    void flushAll()
    setImmersive(true)
  }, [flushAll])

  const exitImmersive = useCallback(() => {
    void flushAll()
    setImmersive(false)
    // 退出后门户编辑器卸载、内联正文重新挂载：把焦点送回正文，不让它落 body。
    window.setTimeout(() => {
      document
        .querySelector<HTMLElement>('.notes-editor:not(.notes-editor-immersive)')
        ?.focus()
    }, 40)
  }, [flushAll])

  useEffect(() => {
    closeRef.current = () => {
      void close()
    }
  }, [close, closeRef])

  const closePopover = useCallback((restoreFocus = false) => {
    setPopoverKind(null)
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus())
    }
  }, [])

  const openPopover = useCallback(
    (kind: ScheduleKind, event: ReactMouseEvent<HTMLButtonElement>) => {
      if (popoverKind === kind) {
        closePopover(true)
        return
      }

      triggerRef.current = event.currentTarget
      setPopoverKind(kind)
    },
    [closePopover, popoverKind]
  )

  // 定位 / 外点 / 滚动 / resize 收起都在公共 hook 里（与 ThemeMenu 同源）。
  // 280 = .detail-popover 宽度；56 = 顶部下界，避开标题栏；预估高度由各弹层
  // 文件导出（372/406/220 的魔法数随弹层搬走）。Esc 路由与 30ms 初始聚焦留在
  // 本组件：前者要看 paletteOpen 并决定收弹层还是收详情栏，后者不能被重定位
  // 重新武装（见 hook 头注释）。
  const { place: popoverPlace, popoverRef } = useAnchoredPopover({
    active: popoverKind !== null,
    anchorRef: triggerRef,
    width: 280,
    minTop: 56,
    estimatedHeight:
      popoverKind === 'due'
        ? DUE_ESTIMATED_HEIGHT
        : popoverKind === 'time'
          ? TIME_ESTIMATED_HEIGHT
          : popoverKind === 'reminder'
            ? REMINDER_ESTIMATED_HEIGHT
            : REPEAT_ESTIMATED_HEIGHT,
    outsideIgnoreSelector: '[data-detail-row]',
    onDismiss: closePopover,
    resetKey: popoverKind
  })

  useEffect(() => {
    if (!popoverKind) return
    const timer = window.setTimeout(() => {
      const root = popoverRef.current
      if (!root) return
      const preferred = root.querySelector<HTMLElement>('[data-popover-focus="true"]')
      const fallback = root.querySelector<HTMLElement>(
        'input, .detail-chip, .dp-day[tabindex="0"], .detail-popover-clear'
      )
      ;(preferred ?? fallback)?.focus()
    }, 30)
    return () => window.clearTimeout(timer)
  }, [popoverKind])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || paletteOpen) return
      // 沉浸书写是详情栏之上的模态层：Esc 只退沉浸，不关详情。
      if (immersive) return
      // 灯箱自己处理 Esc；它的监听在 document 捕获阶段，但如果事件是先派发到
      // window（自动化/合成事件），这里再兜一层，绝不让关预览顺手关掉详情。
      if (document.querySelector('.attachment-lightbox')) return
      event.preventDefault()
      if (popoverKind) {
        closePopover(true)
        return
      }
      void close()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [close, closePopover, immersive, paletteOpen, popoverKind])

  const handleDelete = async () => {
    const row = document.querySelector<HTMLElement>(`[data-task-id="${task.id}"]`)
    const sibling = row?.nextElementSibling ?? row?.previousElementSibling
    const target = sibling?.querySelector<HTMLElement>('.task-open')

    flushedRef.current = true
    await removeTask(task.id)
    requestAnimationFrame(() => {
      ;(target ?? document.querySelector<HTMLElement>('.quick-add input'))?.focus()
    })
  }

  const hasFileDrag = (event: ReactDragEvent<HTMLDivElement>): boolean =>
    event.dataTransfer.types.includes('Files')

  const handleDragEnter = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event)) return
    event.preventDefault()
    dragDepth.current += 1
    setDropActive(true)
  }

  const handleDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event)) return
    // 拖出面板（relatedTarget 在面板外或为空）直接收提示；否则子元素间的
    // enter/leave 成对计数，避免 overlay 因计数漂移残留。
    const next = event.relatedTarget as Node | null
    if (!next || !event.currentTarget.contains(next)) {
      dragDepth.current = 0
      setDropActive(false)
      return
    }
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDropActive(false)
  }

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!hasFileDrag(event)) return
    event.preventDefault()
    dragDepth.current = 0
    setDropActive(false)
    const files = Array.from(event.dataTransfer.files)
    if (files.length > 0) attachmentRef.current?.addFiles(files)
  }

  // 截图粘贴：files 优先；部分平台只把图片放进 items（kind=file）。
  const handlePaste = (event: ReactClipboardEvent<HTMLDivElement>) => {
    const files = Array.from(event.clipboardData.files)
    if (files.length === 0) {
      for (const item of Array.from(event.clipboardData.items)) {
        if (item.kind !== 'file') continue
        const file = item.getAsFile()
        if (file) files.push(file)
      }
    }
    if (files.length === 0) return
    event.preventDefault()
    attachmentRef.current?.addFiles(files)
  }

  // 快捷截止会跳过与当前截止相同的槽位：没有更晚的槽位时返回 null，按钮隐藏。
  const quickDue = quickDuePreset(t, task.dueAt)
  // 摘要只说状态，不再复述日期（日期在下方「截止」行，面板一屏内始终可见）：
  // 逾期报逾期（warning），优先级给色点，重复给图标；三样都没有就不占这一行。
  const overdue = Boolean(task.dueAt) && !task.completed && isOverdue(task.dueAt, task.allDay)
  const showSummary = overdue || task.priority > 0 || Boolean(task.recurrenceRule)

  return (
    <>
      <div className="detail-header">
        <span className={`detail-header-project ${project ? '' : 'muted'}`}>
          {project && <span className="meta-dot" style={{ background: project.color }} />}
          {project?.name ?? t('detail.noProject')}
        </span>
        <div className="detail-header-right">
          <span
            className={`detail-save-status ${saveStatus}`}
            role="status"
            // Discrete commits mean one save per keystroke; announcing each one
            // would talk over the spinbutton readings. Errors still speak.
            aria-live={saveStatus === 'error' ? 'assertive' : 'off'}
          >
            {saveStatus === 'saving'
              ? t('detail.saving')
              : saveStatus === 'saved'
                ? t('detail.saved')
                : saveStatus === 'error'
                  ? t('detail.saveFailed')
                  : ''}
            {saveStatus === 'error' && (
              <button
                className="detail-retry"
                onClick={() => {
                  void flushAll()
                }}
              >
                {t('common.retry')}
              </button>
            )}
          </span>
          {/* 宽屏是内联列，也给一个收起入口：只靠「点其他任务 / Esc」不够
              可发现。用 chevron 指向右侧，不用 ×，避免和系统窗口关闭按钮混淆。
              窄屏是模态抽屉，保留 ×；两条路径都走 close()，写失败不关面板。 */}
          <button
            className="detail-close"
            onClick={() => void close()}
            aria-label={wide ? t('detail.collapse') : t('detail.close')}
            title={wide ? t('detail.collapse') : t('detail.close')}
          >
            {wide ? (
              <ChevronRight size={16} strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <X size={16} strokeWidth={1.8} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div
        className="detail-body"
        onPaste={handlePaste}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <h2 className="sr-only" id="task-detail-heading">
          {title.trim() || task.title || t('detail.taskDetails')}
        </h2>

        <textarea
          ref={titleRef}
          className="detail-title"
          rows={1}
          value={title}
          placeholder={t('detail.titlePlaceholder')}
          aria-label={t('detail.titleLabel')}
          onChange={(event) => changeTitle(event.target.value)}
          onBlur={() => {
            void flushAll()
          }}
          onCompositionStart={() => setTitleComposing(true)}
          onCompositionEnd={() => setTitleComposing(false)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
        />

        {showSummary && (
          <div className="detail-summary">
            {overdue && <span className="detail-summary-due is-overdue">{t('dates.overdue')}</span>}
            {task.priority > 0 && (
              <span className="detail-summary-priority" data-priority={task.priority}>
                <span className="detail-summary-dot" aria-hidden="true" />
                {priorityLabel(task.priority, t)}
              </span>
            )}
            {task.recurrenceRule && (
              <span
                className="detail-summary-repeat"
                title={recurrenceLabel(task.recurrenceRule, locale)}
              >
                <Repeat2 size={10} strokeWidth={1.8} aria-hidden="true" />
              </span>
            )}
          </div>
        )}

        <div className="detail-actions">
          {quickDue && (
            <button
              className="detail-action detail-action-ghost"
              onClick={() => {
                // 快捷截止与日期弹层同一语义：已有截止和提醒时，提醒按相同偏移
                // 一起平移；只改 dueAt 会让提醒漂到新截止之后（或之前）。
                const nextDue = quickDue.value
                if (!task.dueAt || !task.remindAt) {
                  void persist({ dueAt: nextDue })
                  return
                }
                const offset =
                  new Date(task.remindAt).getTime() - new Date(task.dueAt).getTime()
                if (!Number.isFinite(offset)) {
                  void persist({ dueAt: nextDue })
                  return
                }
                void persist({
                  dueAt: nextDue,
                  remindAt: new Date(new Date(nextDue).getTime() + offset).toISOString()
                })
              }}
            >
              <CalendarDays size={14} strokeWidth={1.8} aria-hidden="true" />
              {t('detail.postponeTo', { time: quickDue.label })}
            </button>
          )}
          <button
            className={`detail-action detail-action-ghost ${task.remindAt ? 'is-active' : ''}`}
            aria-haspopup={task.remindAt ? 'dialog' : undefined}
            aria-expanded={task.remindAt ? popoverKind === 'reminder' : undefined}
            onClick={(event) => {
              if (task.remindAt) {
                openPopover('reminder', event)
                return
              }
              void persist({ remindAt: defaultReminderAt(task) })
            }}
          >
            <Bell size={14} strokeWidth={1.8} aria-hidden="true" />
            {task.remindAt ? t('detail.reminded') : t('detail.reminder')}
          </button>
        </div>

        {task.completed && (
          <div className="detail-completed-at">
            <Check size={11} strokeWidth={2} aria-hidden="true" />
            {task.completedAt
              ? t('detail.completedAt', { time: formatCompletedAt(task.completedAt, locale) })
              : t('detail.completedAtUnknown')}
          </div>
        )}

        <div className="detail-notes-wrap">
          <NotesEditor
            value={notes}
            onChange={changeNotes}
            onBlur={() => {
              void flushAll()
            }}
            onCompositionStart={() => setNotesComposing(true)}
            onCompositionEnd={() => setNotesComposing(false)}
            onAttach={() => attachmentRef.current?.pick()}
            immersive={immersive}
            onImmersive={enterImmersive}
            onExitImmersive={exitImmersive}
          />
        </div>

        <AttachmentSection taskId={task.id} handleRef={attachmentRef} />

        <SubtaskList taskId={task.id} total={task.subtaskTotal} done={task.subtaskDone} />

        {/* 内容层（备注/附件/子任务）到此为止；下面是归档层：标签、日程、项目、
            优先级共用同一条 58px 标签列，一行一个字段，整块一屏可读。 */}
        <div className="detail-divider" />

        <div className="detail-meta">
          <TagEditor task={task} persist={persist} />

          <div className="detail-schedule">
            <ScheduleRow
              label={t('detail.due')}
              value={
                task.dueAt
                  ? formatDue(task.dueAt, locale, {
                      timeExplicit: !task.allDay,
                      markOverdue: !task.completed && !task.allDay
                    })
                  : t('detail.addDue')
              }
              relative={task.dueAt ? relativeTime(task.dueAt, locale) : undefined}
              muted={!task.dueAt}
              temporal
              expanded={popoverKind === 'due'}
              onOpen={(event) => openPopover('due', event)}
            />
            <ScheduleRow
              label={t('detail.time')}
              value={task.startAt || task.endAt ? timeSummary(task, t) : t('detail.addTime')}
              muted={!task.startAt && !task.endAt}
              temporal
              expanded={popoverKind === 'time'}
              onOpen={(event) => openPopover('time', event)}
            />
            <ScheduleRow
              label={t('detail.reminder')}
              value={task.remindAt ? reminderSummary(task, t, locale) : t('detail.addReminder')}
              relative={task.remindAt ? relativeTime(task.remindAt, locale) : undefined}
              muted={!task.remindAt}
              temporal
              expanded={popoverKind === 'reminder'}
              onOpen={(event) => openPopover('reminder', event)}
            />
            <ScheduleRow
              label={t('detail.repeat')}
              value={task.recurrenceRule ? recurrenceLabel(task.recurrenceRule, locale) : t('detail.noRepeat')}
              relative={
                task.recurrenceRule && nextRecurrence
                  ? t('detail.nextOccurrence', { date: formatDue(nextRecurrence.toISOString(), locale) })
                  : undefined
              }
              muted={!task.recurrenceRule}
              expanded={popoverKind === 'repeat'}
              onOpen={(event) => openPopover('repeat', event)}
            />
          </div>

          <div className="detail-field">
            <span className="detail-field-label">{t('detail.project')}</span>
            <div className="detail-chips detail-project-chips" role="group" aria-label={t('detail.project')}>
              <button
                className={`detail-chip ${task.projectId ? '' : 'active'}`}
                aria-pressed={!task.projectId}
                onClick={() => {
                  void persist({ projectId: null })
                }}
              >
                {t('detail.noProject')}
              </button>
              {projects.map((item) => (
                <button
                  key={item.id}
                  className={`detail-chip ${task.projectId === item.id ? 'active' : ''}`}
                  aria-pressed={task.projectId === item.id}
                  onClick={() => {
                    void persist({ projectId: item.id })
                  }}
                >
                  <span className="meta-dot" style={{ background: item.color }} />
                  {item.name}
                </button>
              ))}
            </div>
          </div>

          <div className="detail-field">
            <span className="detail-field-label">{t('detail.priority')}</span>
            <div className="detail-priority" role="group" aria-label={t('detail.priority')}>
              {PRIORITIES.map((priority) => (
                <button
                  key={priority}
                  data-priority={priority}
                  className={task.priority === priority ? 'active' : ''}
                  aria-pressed={task.priority === priority}
                  onClick={() => {
                    void persist({ priority })
                  }}
                >
                  {t(`detail.priorityOption.${priority}` as MessageKey)}
                </button>
              ))}
            </div>
          </div>
        </div>

        </div>

      <div className="detail-footer">
        <button className="detail-delete" onClick={() => void handleDelete()}>
          <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
          {t('detail.delete')}
        </button>
        <span className="detail-esc">
          <kbd>Esc</kbd> {t('detail.collapse')}
        </span>
      </div>

      {dropActive && (
        <div className="detail-drop-overlay" aria-hidden="true">
          <Paperclip size={20} strokeWidth={1.7} />
          <span>{t('detail.attachmentDropHint')}</span>
        </div>
      )}

      {popoverKind && (
        <div
          ref={popoverRef}
          className="detail-popover"
          style={{ top: popoverPlace.top, left: popoverPlace.left }}
          role="dialog"
          aria-label={popoverLabel(popoverKind, t)}
        >
          {popoverKind === 'due' && (
            <DuePopover
              task={task}
              onPatch={(patch) => {
                void persist(patch)
              }}
              onClose={() => closePopover(true)}
            />
          )}
          {popoverKind === 'time' && (
            <TimePopover
              task={task}
              onPatch={(patch) => {
                void persist(patch)
              }}
              onClose={() => closePopover(true)}
            />
          )}
          {popoverKind === 'reminder' && (
            <ReminderPopover
              task={task}
              onPatch={(patch) => {
                void persist(patch)
              }}
              onClose={() => closePopover(true)}
            />
          )}
          {popoverKind === 'repeat' && (
            <RepeatPopover
              task={task}
              nextRecurrence={nextRecurrence}
              onPatch={(patch) => {
                void persist(patch)
              }}
            />
          )}
        </div>
      )}
    </>
  )
}

