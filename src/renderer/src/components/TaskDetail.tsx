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
  type ReactNode,
  type RefObject
} from 'react'
import {
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  ListTodo,
  Maximize2,
  Paperclip,
  Plus,
  Repeat2,
  Tag,
  TextAa,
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
import {
  ADD_ESTIMATED_HEIGHT,
  AddPropertyPopover,
  PRIORITY_ESTIMATED_HEIGHT,
  PriorityPopover,
  PROJECT_ESTIMATED_HEIGHT,
  ProjectPopover
} from './detail/PropertyPopover'
import { TagPopover, TAGS_ESTIMATED_HEIGHT } from './detail/TagPopover'
import {
  DETAIL_WIDTH_DEFAULT,
  DETAIL_WIDTH_MAX,
  DETAIL_WIDTH_MIN,
  useDetailWidthStore
} from '../stores/useDetailWidthStore'
import { popoverLabel, priorityLabel, relativeTime, reminderSummary, timeSummary } from './detail/summary'
import type { ScheduleKind, TaskPatch } from './detail/types'

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

// 内容分区：子任务与附件。默认跟内容走——空则收成托盘上的一行，有内容才展开。
type DetailSection = 'subtasks' | 'attachments'
type SectionOverride = 'auto' | 'open' | 'closed'

// 各弹层的首帧预估高度，useAnchoredPopover 实测前用它决定朝上/朝下。
const POPOVER_HEIGHT: Record<ScheduleKind, number> = {
  due: DUE_ESTIMATED_HEIGHT,
  time: TIME_ESTIMATED_HEIGHT,
  reminder: REMINDER_ESTIMATED_HEIGHT,
  repeat: REPEAT_ESTIMATED_HEIGHT,
  tags: TAGS_ESTIMATED_HEIGHT,
  project: PROJECT_ESTIMATED_HEIGHT,
  priority: PRIORITY_ESTIMATED_HEIGHT,
  add: ADD_ESTIMATED_HEIGHT
}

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

// 标题下属性行里的一枚胶囊：图标 + 读数。有值的属性才出现在行里，点开对
// 应弹层；字段名只给读屏（视觉上由图标承担）。
type PropChipProps = {
  kind: ScheduleKind
  expanded: boolean
  onOpen: (event: ReactMouseEvent<HTMLButtonElement>) => void
  className?: string
  title?: string
  children: ReactNode
}

function PropChip({ kind, expanded, onOpen, className = '', title, children }: PropChipProps) {
  return (
    <button
      type="button"
      className={`detail-prop ${className}`}
      data-detail-prop={kind}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      title={title}
      onClick={onOpen}
    >
      {children}
    </button>
  )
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
  // 内联格式工具栏：属性行的「Aa」开关，默认收起，不占正文高度。
  const [toolbarOpen, setToolbarOpen] = useState(false)
  const toolbarToggleRef = useRef<HTMLButtonElement | null>(null)
  // 子任务 / 附件分区：auto 跟着内容走，托盘按钮可以手动覆盖。
  const [sectionOverride, setSectionOverride] = useState<Record<DetailSection, SectionOverride>>({
    subtasks: 'auto',
    attachments: 'auto'
  })
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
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
  // 页脚「保存失败 / 重试」仍可点。注册稳定包装，内部始终调用最新 flush。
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

  // 标题上限三行（88px ≈ 24px × 1.2 × 3）。正文是撑满剩余高度的纸面，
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

  const dismissToolbar = useCallback(() => setToolbarOpen(false), [])

  // 分区开合：展开后把焦点送到该分区的添加入口，省一次点击。
  const subtasksCollapsed =
    sectionOverride.subtasks === 'closed' ||
    (sectionOverride.subtasks === 'auto' && task.subtaskTotal === 0)
  const attachmentsCollapsed =
    sectionOverride.attachments === 'closed' ||
    (sectionOverride.attachments === 'auto' && task.attachmentCount === 0)
  const toggleSection = (section: DetailSection) => {
    const collapsed = section === 'subtasks' ? subtasksCollapsed : attachmentsCollapsed
    setSectionOverride((current) => ({ ...current, [section]: collapsed ? 'open' : 'closed' }))
    if (!collapsed) return
    const selector = section === 'subtasks' ? '[data-subtask-add]' : '[data-attachment-add]'
    window.setTimeout(() => bodyRef.current?.querySelector<HTMLElement>(selector)?.focus(), 0)
  }

  // 定位 / 外点 / 滚动 / resize 收起都在公共 hook 里（与 ThemeMenu 同源）。
  // 280 = .detail-popover 宽度；56 = 顶部下界，避开标题栏；预估高度见
  // POPOVER_HEIGHT。Esc 路由与 30ms 初始聚焦留在本组件：前者要看 paletteOpen
  // 并决定收弹层、收工具栏还是收详情栏，后者不能被重定位重新武装（见 hook 头注释）。
  const { place: popoverPlace, popoverRef } = useAnchoredPopover({
    active: popoverKind !== null,
    anchorRef: triggerRef,
    width: 280,
    minTop: 56,
    estimatedHeight: popoverKind ? POPOVER_HEIGHT[popoverKind] : 0,
    outsideIgnoreSelector: '[data-detail-prop]',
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
        'input, .detail-chip, .dp-day[tabindex="0"], .detail-popover-clear, .detail-prop-menu-item'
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
      // 一次 Esc 只收一层：弹层 → 格式工具栏 → 详情栏。
      if (popoverKind) {
        closePopover(true)
        return
      }
      if (toolbarOpen) {
        setToolbarOpen(false)
        toolbarToggleRef.current?.focus()
        return
      }
      void close()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [close, closePopover, immersive, paletteOpen, popoverKind, toolbarOpen])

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

  // 时间段胶囊只在它比截止时间多说了什么时才出现：起点等于截止、又没有终点
  // 的「时间段」与截止读数完全重合，再放一枚只是重复。
  const timeRedundant =
    Boolean(task.startAt) &&
    !task.endAt &&
    task.dueAt !== null &&
    new Date(task.startAt as string).getTime() === new Date(task.dueAt).getTime()
  const showTimeChip = Boolean(task.startAt || task.endAt) && !timeRedundant

  // 「＋」菜单只列还没填的属性；标签可以贴多个，所以常驻。
  const addableKinds: ScheduleKind[] = []
  if (!task.dueAt) addableKinds.push('due')
  if (!showTimeChip) addableKinds.push('time')
  if (!task.remindAt) addableKinds.push('reminder')
  if (task.dueAt && !task.recurrenceRule) addableKinds.push('repeat')
  addableKinds.push('tags')
  if (!project) addableKinds.push('project')
  if (task.priority === 0) addableKinds.push('priority')

  const overdue = Boolean(task.dueAt) && !task.completed && isOverdue(task.dueAt, task.allDay)
  const subtasksId = `detail-section-subtasks-${task.id}`
  const attachmentsId = `detail-section-attachments-${task.id}`
  const subtaskLabel =
    task.subtaskTotal > 0
      ? `${t('detail.checklist')} ${task.subtaskDone}/${task.subtaskTotal}`
      : subtasksCollapsed
        ? t('detail.subtaskAdd')
        : t('detail.checklist')
  const attachmentLabel =
    task.attachmentCount > 0
      ? `${t('detail.attachments')} ${task.attachmentCount}`
      : t('detail.attachments')

  return (
    <>
      {/* 收起入口浮在右上角：不再为它单留一条头部，标题直接顶格。 */}
      <button
        type="button"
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

      <div
        ref={bodyRef}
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

        {/* 属性行：有值的属性各占一枚胶囊，没值的收进行尾的「＋」；右端是
            正文格式与沉浸书写两个工具按钮。原先的摘要行、快捷动作行和四行
            日程字段都并到了这里。 */}
        <div className="detail-props">
          <div className="detail-props-chips">
            {task.completed && (
              <span className="detail-prop detail-completed-at" role="status">
                <Check size={11} strokeWidth={2} aria-hidden="true" />
                {task.completedAt
                  ? t('detail.completedAt', { time: formatCompletedAt(task.completedAt, locale) })
                  : t('detail.completedAtUnknown')}
              </span>
            )}
            {task.dueAt && (
              <PropChip
                kind="due"
                expanded={popoverKind === 'due'}
                className={overdue ? 'is-overdue' : ''}
                title={relativeTime(task.dueAt, locale)}
                onOpen={(event) => openPopover('due', event)}
              >
                <CalendarDays size={14} aria-hidden="true" />
                <span className="sr-only">{t('detail.due')}</span>
                {overdue && <span className="sr-only">{t('dates.overdue')}</span>}
                <span className="detail-prop-value is-temporal">
                  {formatDue(task.dueAt, locale, { timeExplicit: !task.allDay, markOverdue: false })}
                </span>
              </PropChip>
            )}
            {showTimeChip && (
              <PropChip
                kind="time"
                expanded={popoverKind === 'time'}
                onOpen={(event) => openPopover('time', event)}
              >
                <Clock3 size={14} aria-hidden="true" />
                <span className="sr-only">{t('detail.time')}</span>
                <span className="detail-prop-value is-temporal">{timeSummary(task, t)}</span>
              </PropChip>
            )}
            {task.remindAt && (
              <PropChip
                kind="reminder"
                expanded={popoverKind === 'reminder'}
                className="is-active"
                title={formatDue(task.remindAt, locale, { markOverdue: false })}
                onOpen={(event) => openPopover('reminder', event)}
              >
                <Bell size={14} aria-hidden="true" />
                <span className="sr-only">{t('detail.reminder')}</span>
                <span className="detail-prop-value">{reminderSummary(task, t, locale)}</span>
              </PropChip>
            )}
            {task.recurrenceRule && (
              <PropChip
                kind="repeat"
                expanded={popoverKind === 'repeat'}
                title={
                  nextRecurrence
                    ? t('detail.nextOccurrence', { date: formatDue(nextRecurrence.toISOString(), locale) })
                    : undefined
                }
                onOpen={(event) => openPopover('repeat', event)}
              >
                <Repeat2 size={13} aria-hidden="true" />
                <span className="sr-only">{t('detail.repeat')}</span>
                <span className="detail-prop-value">{recurrenceLabel(task.recurrenceRule, locale)}</span>
              </PropChip>
            )}
            {task.tags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className="detail-prop detail-prop-tag"
                data-detail-prop="tags"
                data-detail-tag={tag.name}
                aria-haspopup="dialog"
                aria-expanded={popoverKind === 'tags'}
                onClick={(event) => openPopover('tags', event)}
              >
                <Tag size={11} aria-hidden="true" />
                <span className="detail-prop-value">{tag.name}</span>
              </button>
            ))}
            {project && (
              <PropChip
                kind="project"
                expanded={popoverKind === 'project'}
                onOpen={(event) => openPopover('project', event)}
              >
                <span className="meta-dot" style={{ background: project.color }} aria-hidden="true" />
                <span className="sr-only">{t('detail.project')}</span>
                <span className="detail-prop-value">{project.name}</span>
              </PropChip>
            )}
            {task.priority > 0 && (
              <PropChip
                kind="priority"
                expanded={popoverKind === 'priority'}
                className="detail-prop-priority"
                onOpen={(event) => openPopover('priority', event)}
              >
                <span className="detail-prop-dot" data-priority={task.priority} aria-hidden="true" />
                {/* 读屏读完整级别名，视觉上只留一个短字。 */}
                <span className="sr-only">{priorityLabel(task.priority, t)}</span>
                <span className="detail-prop-value" aria-hidden="true">
                  {t(`detail.priorityOption.${task.priority}` as MessageKey)}
                </span>
              </PropChip>
            )}
          </div>
          <div className="detail-props-tools">
            {/* 「＋」钉在行尾、不随胶囊折行：属性再多，添加入口也留在首行。 */}
            <button
              type="button"
              className="detail-prop detail-prop-add"
              data-detail-prop="add"
              aria-label={t('detail.addProperty')}
              aria-haspopup="dialog"
              aria-expanded={popoverKind === 'add'}
              title={t('detail.addProperty')}
              onClick={(event) => openPopover('add', event)}
            >
              <Plus size={14} aria-hidden="true" />
            </button>
            {/* 按住不抢正文焦点：选区还在，工具栏里的按钮才作用得到它。 */}
            <button
              ref={toolbarToggleRef}
              type="button"
              className="detail-prop-tool"
              data-notes-toolbar-toggle
              aria-label={t('detail.notesToolbar')}
              title={t('detail.notesToolbar')}
              aria-expanded={toolbarOpen}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setToolbarOpen((open) => !open)}
            >
              {/* 与同一行里的「＋」和属性胶囊同为粗体，一行之内线重要一致。 */}
              <TextAa size={15} weight="bold" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="detail-prop-tool"
              data-notes-immersive
              aria-label={t('detail.notesTool.immersive')}
              title={t('detail.notesTool.immersive')}
              onClick={enterImmersive}
            >
              <Maximize2 size={15} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </div>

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
            onExitImmersive={exitImmersive}
            toolbarOpen={toolbarOpen}
            onToolbarDismiss={dismissToolbar}
          />
        </div>

        {/* 内容分区：空的时候收进下方托盘，把高度让给正文。 */}
        <AttachmentSection
          taskId={task.id}
          handleRef={attachmentRef}
          collapsed={attachmentsCollapsed}
          id={attachmentsId}
        />
        <SubtaskList
          taskId={task.id}
          total={task.subtaskTotal}
          done={task.subtaskDone}
          collapsed={subtasksCollapsed}
          id={subtasksId}
        />
        <div className="detail-tray">
          <button
            type="button"
            className={`detail-tray-btn ${subtasksCollapsed ? '' : 'is-open'}`}
            data-detail-section-toggle="subtasks"
            aria-expanded={!subtasksCollapsed}
            aria-controls={subtasksId}
            onClick={() => toggleSection('subtasks')}
          >
            <ListTodo size={14} aria-hidden="true" />
            <span>{subtaskLabel}</span>
          </button>
          <button
            type="button"
            className={`detail-tray-btn ${attachmentsCollapsed ? '' : 'is-open'}`}
            data-detail-section-toggle="attachments"
            aria-expanded={!attachmentsCollapsed}
            aria-controls={attachmentsId}
            onClick={() => toggleSection('attachments')}
          >
            <Paperclip size={14} aria-hidden="true" />
            <span>{attachmentLabel}</span>
          </button>
        </div>
      </div>

      <div className="detail-footer">
        <button className="detail-delete" onClick={() => void handleDelete()}>
          <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
          {t('detail.delete')}
        </button>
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
        <span className="detail-esc">
          <kbd>Esc</kbd> {t('detail.collapse')}
        </span>
      </div>

      {dropActive && (
        <div className="detail-drop-overlay" aria-hidden="true">
          <Paperclip size={20} strokeWidth={1.7} aria-hidden="true" />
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
          {popoverKind === 'tags' && <TagPopover task={task} persist={persist} />}
          {popoverKind === 'project' && (
            <ProjectPopover
              task={task}
              onPatch={(patch) => {
                void persist(patch)
              }}
              onClose={() => closePopover(true)}
            />
          )}
          {popoverKind === 'priority' && (
            <PriorityPopover
              task={task}
              onPatch={(patch) => {
                void persist(patch)
              }}
              onClose={() => closePopover(true)}
            />
          )}
          {popoverKind === 'add' && (
            <AddPropertyPopover kinds={addableKinds} onPick={setPopoverKind} />
          )}
        </div>
      )}
    </>
  )
}
