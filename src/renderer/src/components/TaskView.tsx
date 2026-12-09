import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { ChevronRight, Plus, Search, Trash2, X } from './Icon'
import type { AppView, Task } from '@shared/types'
import type { MessageKey } from '@shared/i18n'
import { TRASH_RETENTION_DAYS } from '@shared/retention'
import { useTaskStore } from '../stores/useTaskStore'
import { useSelectionStore } from '../stores/useSelectionStore'
import { useShortcutKeys } from '../stores/useShortcutsStore'
import { displayKeys, eventMatchesKeys } from '../lib/shortcuts'
import { useAppVersion } from '../stores/useAppVersion'
import { useMinuteTick } from '../lib/useMinuteTick'
import { hasOpenOverlay } from '../lib/useOverlayClose'
import { useT, useLocale } from '../stores/useLocaleStore'
import { ConfirmDialog } from './ConfirmDialog'
import { EmptyState } from './EmptyState'
import { ProgressRing } from './ProgressRing'
import { QuickAdd } from './QuickAdd'
import { StatsView } from './StatsView'
import { MatrixView } from './MatrixView'
import { MatrixViewMenu } from './matrix/MatrixViewMenu'
import { CalendarView } from './CalendarView'
import { TaskItem } from './TaskItem'
import { TrashItem } from './TrashItem'
import { TaskSortMenu, TaskViewSettingsMenu } from './TaskViewMenus'
import { compareTasksForView } from '../lib/taskSort'
import { useViewPrefsStore } from '../stores/useViewPrefsStore'
import { formatDayKey, formatHeaderDate, taskTimeBucket } from '../lib/dates'
import { matchesCompletedDrill, todayDayKey } from '../lib/stats'

const VIEW_TITLES: Record<AppView, MessageKey> = {
  today: 'nav.view.today',
  upcoming: 'nav.view.upcoming',
  calendar: 'nav.view.calendar',
  all: 'nav.view.all',
  completed: 'nav.view.completed',
  stats: 'nav.view.stats',
  matrix: 'nav.view.matrix',
  trash: 'nav.view.trash'
}

// 详情栏拖宽后主列表会变窄：头部按「实际主栏宽度」降级，不能只看视口
// media query（视口没变，详情栏却可能吃掉半屏）。
const NARROW_HEADER_PX = 720

function viewEyebrow(view: AppView, locale: 'zh-CN' | 'en', t: (key: MessageKey, params?: Record<string, string | number>) => string): string {
  if (view === 'today') return formatHeaderDate(locale)
  if (view === 'upcoming') return t('views.eyebrow.upcoming')
  if (view === 'calendar') return t('views.eyebrow.calendar')
  if (view === 'completed') return t('views.eyebrow.completed')
  if (view === 'stats') return t('views.eyebrow.stats')
  if (view === 'matrix') return t('views.eyebrow.matrix')
  if (view === 'trash') return t('views.eyebrow.trash', { days: TRASH_RETENTION_DAYS })
  return t('views.eyebrow.all')
}

export function TaskView() {
  const t = useT()
  const locale = useLocale()
  const tasks = useTaskStore((state) => state.tasks)
  const trashedTasks = useTaskStore((state) => state.trashedTasks)
  const projects = useTaskStore((state) => state.projects)
  const view = useTaskStore((state) => state.view)
  const projectFilter = useTaskStore((state) => state.projectFilter)
  const tagFilter = useTaskStore((state) => state.tagFilter)
  const completedDrill = useTaskStore((state) => state.completedDrill)
  const clearCompletedDrill = useTaskStore((state) => state.clearCompletedDrill)
  const tags = useTaskStore((state) => state.tags)
  const setView = useTaskStore((state) => state.setView)
  const setPaletteOpen = useTaskStore((state) => state.setPaletteOpen)
  const selectedTaskId = useTaskStore((state) => state.selectedTaskId)
  const paletteOpen = useTaskStore((state) => state.paletteOpen)
  const trashConfirm = useTaskStore((state) => state.trashConfirm)
  const setTrashConfirm = useTaskStore((state) => state.setTrashConfirm)
  const deleteForever = useTaskStore((state) => state.deleteForever)
  const deleteForeverMany = useTaskStore((state) => state.deleteForeverMany)
  const removeTasks = useTaskStore((state) => state.removeTasks)
  const emptyTrash = useTaskStore((state) => state.emptyTrash)
  // 多选（最小闭环）：选中集合只属于当前视图，切视图/筛选即清空。
  const selectionActive = useSelectionStore((state) => state.active)
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const clearSelection = useSelectionStore((state) => state.clear)
  const selectAll = useSelectionStore((state) => state.selectAll)
  const setSelectionOrder = useSelectionStore((state) => state.setOrder)

  // 钉底状态栏的条件渐隐带：仅「下面还有内容没滚完」时亮（scrollTop +
  // clientHeight < scrollHeight - 8），滚到底/短内容关闭——resting 态与
  // 归档不被染灰。scroll + ResizeObserver 双源（内容长高/视口变化都重算），
  // setState 同值自动 bail，零额外渲染。
  const mainRef = useRef<HTMLElement>(null)
  // 头部 + 快速添加作为一个整体离开视口后，顶部只留「今天 + 日期」的紧凑条；
  // 用 IntersectionObserver 而不是滚动位置阈值，列表长短/窗口缩放都自动成立。
  const viewTopRef = useRef<HTMLDivElement>(null)
  const [compactHead, setCompactHead] = useState(false)
  const [fadeBottom, setFadeBottom] = useState(false)
  // 顶部对称渐隐：滚动离开原位后才亮，标题/列表行不会从硬边直切出来。
  const [fadeTop, setFadeTop] = useState(false)
  useEffect(() => {
    const el = mainRef.current
    if (!el) return
    const update = () => {
      setFadeBottom(el.scrollTop + el.clientHeight < el.scrollHeight - 8)
      setFadeTop(el.scrollTop > 2)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  }, [view])
  // 紧凑头部：整块「标题 + 添加任务框」离开主区可视范围后出现；回来即收。
  // root 用 .main 而不是视口，页脚/侧栏/独立窗口都不干扰判定。
  useEffect(() => {
    const root = mainRef.current
    const top = viewTopRef.current
    if (!root || !top) return
    const observer = new IntersectionObserver(
      ([entry]) => setCompactHead(!entry.isIntersecting),
      { root, threshold: 0 }
    )
    observer.observe(top)
    return () => observer.disconnect()
  }, [view])
  // 主栏宽度变化（窗口缩放、详情栏拖动）时切换紧凑头部：搜索收成图标、
  // 标题降一号并截断，避免「今天」被挤成逐字竖排。用 ResizeObserver 而不是
  // 视口 media query——详情栏拖宽时视口没变，但主栏已经窄了。
  const viewHeaderRef = useRef<HTMLElement>(null)
  const [narrowHeader, setNarrowHeader] = useState(false)
  useLayoutEffect(() => {
    const el = viewHeaderRef.current
    if (!el) return
    const update = () => {
      const width = el.getBoundingClientRect().width
      setNarrowHeader(width > 0 && width < NARROW_HEADER_PX)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  // 页脚常驻，挂载即取；与设置面板共用同一份版本号。
  const version = useAppVersion()

  // 已完成区默认折叠：组件内状态，不持久化——每次启动回到折叠。
  // 勾选完成不自动展开（防抢焦点）：行从活动区退场，只有计数 +1。
  const [completedExpanded, setCompletedExpanded] = useState(false)
  const [bulkPurgeOpen, setBulkPurgeOpen] = useState(false)
  // 待办 / 无期限两个分组也可折叠：组件内状态，与已完成区同一套交互。
  const [todoCollapsed, setTodoCollapsed] = useState(false)
  const [reminderOnlyCollapsed, setReminderOnlyCollapsed] = useState(false)
  const [noDueCollapsed, setNoDueCollapsed] = useState(false)
  // 排序与显示开关是持久化的视图偏好（localStorage，不进数据库）。
  const sortKey = useViewPrefsStore((state) => state.sortKey)
  const showCompleted = useViewPrefsStore((state) => state.showCompleted)
  const showNoDue = useViewPrefsStore((state) => state.showNoDue)
  // 跨午夜重算「今天/即将到来」：常驻托盘整夜无写库时，focus 的修订号门控
  // 会跳过全量拉取，只有分钟 tick 能让派生列表重新判断日界。
  const nowTick = useMinuteTick()

  const quickAddRef = useRef<HTMLInputElement>(null)
  // 确认后的焦点落点：undefined = 取消（trap 自己还焦点），null = 主区域，
  // 元素 = 邻行。等对话框退场完成再落，避免和 trap 的清理抢焦点。
  const focusAfterExit = useRef<HTMLElement | null | undefined>(undefined)

  // 切视图 / 切项目或标签筛选时重置为折叠：展开是「当下想翻旧账」的临时
  // 意图，换个上下文就收回，避免带着上一个视图的展开态进入新列表。
  useEffect(() => {
    setCompletedExpanded(false)
    setTodoCollapsed(false)
    setNoDueCollapsed(false)
  }, [view, projectFilter, tagFilter])
  // 从统计页带着筛选点进来时完成区直接展开：筛出来的这些就是要看的内容。
  useEffect(() => {
    if (completedDrill) setCompletedExpanded(true)
  }, [completedDrill])

  useEffect(() => {
    const focusQuickAdd = (event: Event) => {
      // 确认弹窗或命令面板开着时不路由：模态期间背景视图不该被切走，
      // 更不能把焦点送到遮罩背后的输入框（全局热键也会派发这个事件）。
      // 必须读实时 store：命令面板的「新建任务」是先 setOpen(false) 再同步
      // 派发事件，闭包里的 paletteOpen 还是旧值，会把这条命令自己挡掉。
      const live = useTaskStore.getState()
      if (live.trashConfirm || live.paletteOpen || hasOpenOverlay()) return
      // 全局热键要求无论当前在哪个视图都回「今天」；N 键不带 detail，行为不变。
      const forceToday =
        (event as CustomEvent<{ forceToday?: boolean } | undefined>).detail?.forceToday === true
      if (forceToday && view !== 'today') {
        setView('today')
        requestAnimationFrame(() => quickAddRef.current?.focus())
        return
      }
      if (quickAddRef.current) {
        quickAddRef.current.focus()
        return
      }
      // 回收站/已完成与统计等派生页不挂输入框：路由回「今天」再聚焦。
      // N、面板「新建任务」和 footer 提示都走这一条事件路径，提示不是假 affordance。
      if (
        view === 'trash' ||
        view === 'completed' ||
        view === 'stats' ||
        view === 'matrix' ||
        view === 'calendar'
      ) {
        setView('today')
        requestAnimationFrame(() => quickAddRef.current?.focus())
      }
    }
    window.addEventListener('polaris:quick-add', focusQuickAdd)
    return () => window.removeEventListener('polaris:quick-add', focusQuickAdd)
  }, [view, setView, trashConfirm, paletteOpen])

  const quickAddKeys = useShortcutKeys('quick-add')
  const paletteKeys = useShortcutKeys('command-palette')

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'

      if (
        !typing &&
        !selectedTaskId &&
        !paletteOpen &&
        !trashConfirm &&
        !hasOpenOverlay() &&
        eventMatchesKeys(event, quickAddKeys)
      ) {
        event.preventDefault()
        window.dispatchEvent(new CustomEvent('polaris:quick-add'))
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedTaskId, paletteOpen, trashConfirm, quickAddKeys])

  const { visible, scheduled, reminderOnly, noDue, completed, totalToday, doneToday } = useMemo(() => {
    // 项目与标签筛选互斥（store 保证），双条件叠加让语义自洽。
    const inProject = (task: Task) =>
      (!projectFilter || task.projectId === projectFilter) &&
      (!tagFilter || task.tags.some((tag) => tag.id === tagFilter))
    // 统计页点进来的筛选只收窄「已完成」视图的完成区，口径与统计页一致。
    // nowTick 只是分钟级的重渲染信号，真实时刻要另外取。
    const drillNow = new Date()
    const inDrill = (task: Task) =>
      view !== 'completed' ||
      !completedDrill ||
      matchesCompletedDrill(task, completedDrill, projects, drillNow)

    const active = tasks.filter((task) => !task.completed && inProject(task))
    const completedTasks = tasks.filter(
      (task) => task.completed && inProject(task) && inDrill(task)
    )

    const todayActive = tasks.filter(
      (task) => !task.completed && taskTimeBucket(task) === 'today'
    )
    const todayDone = tasks.filter(
      (task) => task.completed && taskTimeBucket(task) === 'today'
    )

    let filtered: Task[]
    if (view === 'trash') {
      filtered = trashedTasks
    } else if (view === 'completed') {
      filtered = []
    } else if (view === 'today') {
      filtered = active.filter((task) => taskTimeBucket(task) === 'today')
    } else if (view === 'upcoming') {
      filtered = active.filter((task) => taskTimeBucket(task) === 'upcoming')
    } else {
      filtered = active
    }

    const completedForView =
      view === 'trash'
        ? []
        : view === 'today'
          ? completedTasks.filter((task) => taskTimeBucket(task) === 'today')
          : view === 'upcoming'
            ? completedTasks.filter((task) => taskTimeBucket(task) === 'upcoming')
            : completedTasks

    // 已完成区按完成时间倒序：刚勾掉的任务总在最上面。DB 的全局顺序按截止
    // 时间服务未完成区，直接沿用会让新完成的任务沉到中间，找不回来。
    completedForView.sort((a, b) =>
      (b.completedAt ?? '').localeCompare(a.completedAt ?? '')
    )

    // 无截止任务单独成组：它们没有时间轴，混在按日期推进的行里会打断阅读
    // 顺序。回收站不拆——删除时间才是它的轴；「无期限单独分组」关闭时它们
    // 留在主列表末尾（只是不分组），不丢任务。
    //
    // 今天/即将到来例外：只设提醒、没有截止的任务按提醒时间归入对应视图，
    // 单独成「仅提醒」组；它们不参与无期限分组，也不产生逾期语义。
    const isTimeView = view === 'today' || view === 'upcoming'
    const isReminderOnly = (task: Task) => !task.dueAt && Boolean(task.remindAt)
    const reminderOnlyRaw = isTimeView ? filtered.filter(isReminderOnly) : []
    const noDueRaw =
      view === 'trash' || isTimeView || !showNoDue
        ? []
        : filtered.filter((task) => !task.dueAt)
    const scheduledRaw = isTimeView
      ? filtered.filter((task) => task.dueAt)
      : noDueRaw.length > 0
        ? filtered.filter((task) => task.dueAt)
        : filtered

    // 排序只作用于未完成区；回收站保持删除顺序。
    const ordered = (list: Task[]): Task[] =>
      view === 'trash' ? list : [...list].sort((a, b) => compareTasksForView(a, b, sortKey))
    // 仅提醒组按提醒时间升序；同一时刻再走视图排序（优先级/创建时间）。
    const orderedReminderOnly = (list: Task[]): Task[] =>
      [...list].sort((a, b) => {
        const at = (value: string | null): number => {
          const ms = value ? new Date(value).getTime() : Number.NaN
          return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY
        }
        const diff = at(a.remindAt) - at(b.remindAt)
        return diff || compareTasksForView(a, b, sortKey)
      })

    return {
      visible: filtered,
      scheduled: ordered(scheduledRaw),
      reminderOnly: orderedReminderOnly(reminderOnlyRaw),
      noDue: ordered(noDueRaw),
      completed: completedForView,
      totalToday: todayActive.length + todayDone.length,
      doneToday: todayDone.length
    }
  }, [tasks, trashedTasks, view, projectFilter, tagFilter, completedDrill, projects, nowTick, sortKey, showNoDue])

  // 「已完成」视图本身就是看完成项的地方：全局的显示开关在那里不该把
  // 唯一列表藏掉，否则侧栏角标仍有数字、页面却报「还没有完成的任务」。
  const showCompletedSection = view === 'completed' || showCompleted

  // 多选：当前视图活动任务的顺序（Shift 范围选择用）。切视图/筛选清空选择；
  // 首次进入多选时收起详情，避免批量条与详情面板同时占着屏幕。
  const selectableIds = useMemo(
    () => [...scheduled, ...reminderOnly, ...noDue].map((task) => task.id),
    [scheduled, reminderOnly, noDue]
  )
  useEffect(() => {
    clearSelection()
  }, [view, projectFilter, tagFilter, clearSelection])
  useEffect(() => {
    setSelectionOrder(selectableIds)
  }, [selectableIds, setSelectionOrder])
  useEffect(() => {
    if (!selectionActive) return
    if (useTaskStore.getState().selectedTaskId) void useTaskStore.getState().selectTask(null)
  }, [selectionActive])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // 事件目标可能是 window（自动化派发）或文档节点；只有元素才做 closest。
      const target = event.target instanceof HTMLElement ? event.target : null
      const typing = target?.closest('input, textarea, [contenteditable="true"]') != null
      if (typing) return
      // Esc 退出多选优先于关闭详情/弹层；浮层开着时让浮层自己处理。
      if (selectionActive && event.key === 'Escape') {
        if (paletteOpen || trashConfirm || bulkPurgeOpen || hasOpenOverlay()) return
        event.preventDefault()
        event.stopPropagation()
        clearSelection()
        return
      }
      // Ctrl/Cmd+A 全选当前视图的活动任务（只在列表/回收站，不劫持输入框）。
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
        if (view === 'stats' || view === 'matrix' || view === 'calendar') return
        if (selectableIds.length === 0) return
        if (paletteOpen || trashConfirm || hasOpenOverlay()) return
        event.preventDefault()
        selectAll()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [
    selectionActive,
    clearSelection,
    selectAll,
    selectableIds,
    view,
    paletteOpen,
    trashConfirm,
    bulkPurgeOpen
  ])

  const handleBulkDelete = () => {
    const ids = [...selectedIds]
    if (ids.length === 0) return
    clearSelection()
    void removeTasks(ids)
  }

  const handleBulkPurge = () => {
    const ids = [...selectedIds]
    setBulkPurgeOpen(false)
    clearSelection()
    if (ids.length > 0) void deleteForeverMany(ids)
  }

  const projectName = projectFilter
    ? projects.find((project) => project.id === projectFilter)?.name
    : undefined
  const tagName = tagFilter ? tags.find((tag) => tag.id === tagFilter)?.name : undefined
  const title = projectName ?? (tagName ? `#${tagName}` : t(VIEW_TITLES[view]))
  // 统计页带来的筛选落在副标题那一行：说明「现在看的是哪些」，旁边给一枚清除。
  const drillText = useMemo(() => {
    if (view !== 'completed' || !completedDrill) return ''
    const count = completed.length
    if (completedDrill.kind === 'project') {
      const name = completedDrill.projectId
        ? projects.find((project) => project.id === completedDrill.projectId)?.name
        : undefined
      return t('stats.drillProject', { name: name ?? t('detail.noProject'), count })
    }
    if (completedDrill.kind === 'week') return t('stats.drillWeek', { count })
    return completedDrill.day === todayDayKey(new Date())
      ? t('stats.drillToday', { count })
      : t('stats.drillDay', { date: formatDayKey(completedDrill.day, locale), count })
  }, [view, completedDrill, completed, projects, nowTick, locale, t])
  const subtitle =
    drillText ||
    (projectFilter || tagFilter
      ? t('views.incompleteCount', { count: visible.length })
      : viewEyebrow(view, locale, t))
  const progress = totalToday === 0 ? 0 : doneToday / totalToday

  const confirmMessage = trashConfirm
    ? trashConfirm.kind === 'purge'
      ? t('views.purgeConfirm', { title: trashConfirm.task.title })
      : t('views.emptyConfirm', { count: trashedTasks.length })
    : ''

  const runConfirm = () => {
    if (!trashConfirm) return
    if (trashConfirm.kind === 'empty') {
      // 清空后触发按钮变禁用，接不住还焦点；落回主区域。
      focusAfterExit.current = null
      setTrashConfirm(null)
      void emptyTrash()
      return
    }
    const id = trashConfirm.task.id
    const row = document.querySelector<HTMLElement>(`[data-task-id="${CSS.escape(id)}"]`)
    const sibling = row?.nextElementSibling ?? row?.previousElementSibling
    focusAfterExit.current = sibling?.querySelector<HTMLElement>('.trash-restore') ?? null
    setTrashConfirm(null)
    void deleteForever(id)
  }

  const handleConfirmExitComplete = () => {
    const target = focusAfterExit.current
    focusAfterExit.current = undefined
    if (target === undefined) return
    requestAnimationFrame(() => {
      // 退场期间又开了新对话框的话，别把焦点从新触发者手里抢走。
      if (document.querySelector('.confirm-panel')) return
      // 邻行可能已随退场卸载（reduced-motion 下立即卸载），聚焦它会丢到 body。
      const live = target?.isConnected ? target : document.querySelector<HTMLElement>('.main')
      live?.focus()
    })
  }

  const hasQuickAdd =
    view !== 'completed' && view !== 'trash' && view !== 'stats' && view !== 'matrix' && view !== 'calendar'
  // 紧凑栏承接的是完整头部那一组控件（搜索/排序/显示/进度），回收站、
  // 统计、矩阵、日历各自有专用头部，滚动态不重复给一套。
  const compactActions =
    view !== 'trash' && view !== 'stats' && view !== 'matrix' && view !== 'calendar'

  return (
    <main
      ref={mainRef}
      className={`main${fadeTop ? ' can-scroll-up' : ''}${fadeBottom ? ' can-scroll-down' : ''}${
        view === 'calendar' || view === 'matrix' ? '' : ' main--flow'
      }`}
      id="main-content"
      tabIndex={-1}
    >
      <div className="scroll-fade-top" aria-hidden="true" />
      <div className="main-inner">
        <div ref={viewTopRef} className="view-top">
          <header ref={viewHeaderRef} className={`view-header${narrowHeader ? ' is-narrow' : ''}`}>
            <div>
              {drillText ? (
                <div className="view-eyebrow view-drill">
                  <span className="view-drill-label">{drillText}</span>
                  <button
                    type="button"
                    className="view-drill-clear"
                    aria-label={t('stats.drillClear')}
                    title={t('stats.drillClear')}
                    onClick={clearCompletedDrill}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="view-eyebrow">{subtitle}</div>
              )}
              <h1 className="view-title" title={title}>{title}</h1>
            </div>
            <div className={`header-actions${compactHead && compactActions ? ' is-compact-hidden' : ''}`}>
              {view === 'trash' ? (
                <button
                  className="trash-empty-trigger"
                  disabled={trashedTasks.length === 0}
                  onClick={() => setTrashConfirm({ kind: 'empty' })}
                >
                  <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
                  <span>{t('views.emptyTrash')}</span>
                </button>
              ) : view === 'stats' || view === 'matrix' || view === 'calendar' ? (
                <>
                  <button
                    className="search-trigger"
                    aria-label={t('common.search')}
                    title={`${t('common.search')} (${displayKeys(paletteKeys)})`}
                    onClick={() => setPaletteOpen(true)}
                  >
                    <Search size={16} strokeWidth={1.8} aria-hidden="true" />
                    <span>{t('common.search')}</span>
                    <kbd>{displayKeys(paletteKeys)}</kbd>
                  </button>
                  {view === 'matrix' && <MatrixViewMenu />}
                </>
              ) : (
                <>
                  <button
                    className="search-trigger"
                    aria-label={t('common.search')}
                    title={`${t('common.search')} (${displayKeys(paletteKeys)})`}
                    onClick={() => setPaletteOpen(true)}
                  >
                    <Search size={16} strokeWidth={1.8} aria-hidden="true" />
                    <span>{t('common.search')}</span>
                    <kbd>{displayKeys(paletteKeys)}</kbd>
                  </button>
                  {view !== 'completed' && <TaskSortMenu />}
                  {view !== 'completed' && (
                    <TaskViewSettingsMenu showNoDueOption={view !== 'today' && view !== 'upcoming'} />
                  )}
                  <ProgressRing value={progress} label={`${doneToday}/${totalToday}`} />
                </>
              )}
            </div>
          </header>

          {hasQuickAdd && (
            <QuickAdd inputRef={quickAddRef} />
          )}
        </div>

        {/* 滚动态标题栏：标题/日期只做视觉定位（读屏读完整头部），右侧
            控件是完整头部那一组的紧凑副本，滚回顶部即卸载、完整头部复原。 */}
        <div
          className={`view-compact-head${compactHead ? ' is-visible' : ''}`}
          aria-hidden={compactHead && compactActions ? undefined : true}
        >
          <div className="view-compact-head-inner">
            <div className="view-compact-meta" aria-hidden="true">
              <span className="view-compact-title">{title}</span>
              <span className="view-compact-eyebrow">{subtitle}</span>
            </div>
            {compactHead && compactActions && (
              <div className="view-compact-actions" role="group" aria-label={title}>
                {hasQuickAdd && (
                  <button
                    type="button"
                    className="view-compact-btn is-primary"
                    data-compact-quick-add
                    aria-label={t('views.footer.newTask')}
                    title={`${t('views.footer.newTask')} (${displayKeys(quickAddKeys)})`}
                    onClick={() => window.dispatchEvent(new CustomEvent('polaris:quick-add'))}
                  >
                    <Plus size={15} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="view-compact-btn"
                  aria-label={t('common.search')}
                  title={`${t('common.search')} (${displayKeys(paletteKeys)})`}
                  onClick={() => setPaletteOpen(true)}
                >
                  <Search size={15} strokeWidth={1.8} aria-hidden="true" />
                </button>
                {view !== 'completed' && <TaskSortMenu />}
                {view !== 'completed' && (
                  <TaskViewSettingsMenu showNoDueOption={view !== 'today' && view !== 'upcoming'} />
                )}
                <ProgressRing value={progress} label={`${doneToday}/${totalToday}`} />
              </div>
            )}
          </div>
        </div>

        {view === 'stats' ? (
          <StatsView />
        ) : view === 'matrix' ? (
          <MatrixView />
        ) : view === 'calendar' ? (
          <CalendarView />
        ) : visible.length === 0 && (completed.length === 0 || !showCompletedSection) ? (
          <EmptyState view={view} />
        ) : (
          <div className={`task-sections${hasQuickAdd ? ' has-quick-add' : ''}`}>
            {scheduled.length > 0 && (
              <section className="task-section">
                <button
                  type="button"
                  className="section-label section-toggle"
                  aria-expanded={!todoCollapsed}
                  aria-controls="todo-task-list"
                  onClick={() => setTodoCollapsed((value) => !value)}
                >
                  <ChevronRight size={12} className="section-chevron" aria-hidden="true" />
                  <span>
                    {view === 'today'
                      ? t('views.section.today')
                      : view === 'upcoming'
                        ? t('views.section.upcoming')
                        : view === 'trash'
                          ? t('views.section.trash')
                          : t('views.section.todo')}
                  </span>
                  <span className="section-count">{scheduled.length}</span>
                </button>
                <div className="task-list" id="todo-task-list" hidden={todoCollapsed}>
                  {!todoCollapsed && (
                  <AnimatePresence initial={false}>
                    {scheduled.map((task) =>
                      view === 'trash' ? (
                        <TrashItem
                          key={task.id}
                          task={task}
                          onAskPurge={(target) => setTrashConfirm({ kind: 'purge', task: target })}
                        />
                      ) : (
                        <TaskItem key={task.id} task={task} />
                      )
                    )}
                  </AnimatePresence>
                  )}
                </div>
              </section>
            )}

            {reminderOnly.length > 0 && (
              <section className="task-section reminder-only-section" data-reminder-only>
                <button
                  type="button"
                  className="section-label section-toggle"
                  aria-expanded={!reminderOnlyCollapsed}
                  aria-controls="reminder-only-task-list"
                  onClick={() => setReminderOnlyCollapsed((value) => !value)}
                >
                  <ChevronRight size={12} className="section-chevron" aria-hidden="true" />
                  <span>{t('views.section.reminderOnly')}</span>
                  <span className="section-count">{reminderOnly.length}</span>
                </button>
                <div className="task-list" id="reminder-only-task-list" hidden={reminderOnlyCollapsed}>
                  {!reminderOnlyCollapsed && (
                    <AnimatePresence initial={false}>
                      {reminderOnly.map((task) => (
                        <TaskItem key={task.id} task={task} />
                      ))}
                    </AnimatePresence>
                  )}
                </div>
              </section>
            )}

            {noDue.length > 0 && (
              <section className="task-section no-due-section">
                <button
                  type="button"
                  className="section-label section-toggle"
                  aria-expanded={!noDueCollapsed}
                  aria-controls="no-due-task-list"
                  onClick={() => setNoDueCollapsed((value) => !value)}
                >
                  <ChevronRight size={12} className="section-chevron" aria-hidden="true" />
                  <span>{t('views.section.noDue')}</span>
                  <span className="section-count">{noDue.length}</span>
                </button>
                <div className="task-list" id="no-due-task-list" hidden={noDueCollapsed}>
                  {!noDueCollapsed && (
                    <AnimatePresence initial={false}>
                      {noDue.map((task) => (
                        <TaskItem key={task.id} task={task} />
                      ))}
                    </AnimatePresence>
                  )}
                </div>
              </section>
            )}

            {completed.length > 0 && showCompletedSection && (
              <section className="task-section completed-section">
                {/* 折叠开关沿用区头视觉（.section-label），原生 button 自带
                    Enter/空格语义；chevron 随 aria-expanded 旋转指示方向。 */}
                <button
                  type="button"
                  className="section-label completed-toggle"
                  aria-expanded={completedExpanded}
                  aria-controls="completed-task-list"
                  onClick={() => setCompletedExpanded((value) => !value)}
                >
                  <ChevronRight size={12} className="completed-chevron" aria-hidden="true" />
                  <span className="completed-toggle-label">
                    {t('views.completedToggle', { count: completed.length })}
                  </span>
                </button>
                {/* 容器常驻（aria-controls 始终有落点），行随展开态条件挂载：
                    收起即卸载而非视觉隐藏，展开态下单行进出仍走 AnimatePresence。 */}
                <div className="task-list" id="completed-task-list" hidden={!completedExpanded}>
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
        )}

        <div className="view-footer">
          <span>
            <kbd>{displayKeys(quickAddKeys)}</kbd> {t('views.footer.newTask')}
          </span>
          <span>
            <kbd>{displayKeys(paletteKeys)}</kbd> {t('views.footer.palette')}
          </span>
          <span className="footer-brand">
            Polaris
            {version && (
              <>
                {' '}
                <span className="footer-version">{version}</span>
              </>
            )}
          </span>
          {selectionActive && selectedIds.size > 0 && (
            // 批量条绝对覆盖在页脚上：默认提示只做 visibility 隐藏、保留占位，
            // 页脚高度与列表位置都不变（零抖动）。
            <div
              className="bulk-bar footer-bulk"
              data-bulk-bar
              role="toolbar"
              aria-label={t('views.bulk.aria')}
            >
              <span className="bulk-count" data-bulk-count>
                {t('views.bulk.selected', { count: selectedIds.size })}
              </span>
              <span className="bulk-actions">
                <button
                  type="button"
                  className="bulk-btn is-danger"
                  data-bulk-delete
                  onClick={() => {
                    if (view === 'trash') setBulkPurgeOpen(true)
                    else handleBulkDelete()
                  }}
                >
                  {view === 'trash' ? t('views.bulk.purge') : t('views.bulk.delete')}
                </button>
                <button
                  type="button"
                  className="bulk-btn"
                  data-bulk-cancel
                  onClick={clearSelection}
                >
                  {t('views.bulk.cancel')}
                </button>
              </span>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence onExitComplete={handleConfirmExitComplete}>
        {trashConfirm && (
          <ConfirmDialog
            message={confirmMessage}
            confirmLabel={
              trashConfirm.kind === 'empty' ? t('views.emptyLabel') : t('views.purgeLabel')
            }
            onConfirm={runConfirm}
            onClose={() => setTrashConfirm(null)}
          />
        )}
        {bulkPurgeOpen && (
          <ConfirmDialog
            message={t('views.bulk.purgeConfirm', { count: selectedIds.size })}
            confirmLabel={t('views.bulk.purge')}
            onConfirm={handleBulkPurge}
            onClose={() => setBulkPurgeOpen(false)}
          />
        )}
      </AnimatePresence>
    </main>
  )
}