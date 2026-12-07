import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { ArrowSquareOut, Check, DotsThree, Plus, X } from '@phosphor-icons/react'
import type { Locale, MessageKey } from '@shared/i18n'
import type { Project, Task } from '@shared/types'
import { WIDGET_SIZE_ORDER, type WidgetSize } from '@shared/widgetSettings'
import {
  isWidgetTaskOverdue,
  selectUpcomingWidgetTasks,
  selectWidgetTasks,
  widgetDayProgress
} from '@shared/widgetData'
import { formatDue, formatHeaderDate } from '../../lib/dates'
import { useLocale, useT, type Translate } from '../../stores/useLocaleStore'
import { LocaleSync } from '../LocaleSync'
import { ThemeSync } from '../ThemeSync'

const WIDGET_SIZE_LABEL: Record<WidgetSize, MessageKey> = {
  compact: 'settings.widgetSizeCompact',
  standard: 'settings.widgetSizeStandard',
  spacious: 'settings.widgetSizeSpacious'
}

type WidgetTaskRowProps = {
  task: Task
  project?: Project
  overdue: boolean
  busy: boolean
  locale: Locale
  t: Translate
  onComplete: (task: Task) => void
  onOpen: (task: Task) => void
}

function WidgetTaskRow({
  task,
  project,
  overdue,
  busy,
  locale,
  t,
  onComplete,
  onOpen
}: WidgetTaskRowProps) {
  return (
    <div className="widget-task" role="listitem">
      <button
        type="button"
        className="widget-check"
        aria-label={t('views.item.markComplete')}
        title={t('views.item.markComplete')}
        disabled={busy}
        onClick={() => onComplete(task)}
      >
        <Check size={11} weight="bold" aria-hidden />
      </button>
      <button
        type="button"
        className="widget-task-main"
        onClick={() => onOpen(task)}
        title={t('widget.openTask')}
      >
        <span className="widget-task-title">{task.title}</span>
        <span className="widget-task-meta">
          {project && (
            <span className="widget-project">
              <span className="widget-project-dot" style={{ background: project.color }} aria-hidden />
              <span className="widget-project-name">{project.name}</span>
            </span>
          )}
          {task.dueAt && (
            <span className={`widget-due ${overdue ? 'is-overdue' : ''}`}>
              {formatDue(task.dueAt, locale, { timeExplicit: !task.allDay })}
            </span>
          )}
        </span>
      </button>
    </div>
  )
}

// 桌面小组件的渲染根：今日 + 逾期，下面补 2–3 条「接下来」。
// 不挂 App——那会把整套快捷键、命令面板、侧栏 store 都点着；这里只读
// tasks/projects 两个列表，按 revision 轮询增量刷新。
export function WidgetView() {
  const t = useT()
  const locale = useLocale()
  const [tasks, setTasks] = useState<Task[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())
  const [size, setSize] = useState<WidgetSize>('standard')
  const [menuOpen, setMenuOpen] = useState(false)
  const revisionRef = useRef<number | null>(null)
  const mountedRef = useRef(true)
  const dragRef = useRef(false)
  const resizeRef = useRef(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const menuButtonRef = useRef<HTMLButtonElement | null>(null)

  const load = useCallback(async (force = false) => {
    try {
      const revision = await window.polaris.data.getRevision()
      if (!force && revisionRef.current === revision) return
      const [nextTasks, nextProjects] = await Promise.all([
        window.polaris.tasks.list(),
        window.polaris.projects.list()
      ])
      if (!mountedRef.current) return
      revisionRef.current = revision
      setTasks(nextTasks)
      setProjects(nextProjects)
      setError(false)
    } catch (loadError) {
      console.error('Failed to load widget data:', loadError)
      if (mountedRef.current) setError(true)
    } finally {
      if (mountedRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    void load(true)
    // 2.5s 的修订号探针：SQLite 读一个整数，远比整表 IPC 便宜；没变化就跳过。
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, 2500)
    const refresh = () => {
      if (document.visibilityState === 'visible') void load(true)
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      mountedRef.current = false
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [load])

  // 「今天」的边界要在跨零点后自己翻页，不能等下一次数据写入。
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  // 尺寸档来自主进程 meta；菜单打开时再刷一次，设置页改过也能跟上。
  useEffect(() => {
    void window.polaris.widget
      .getState()
      .then((state) => {
        if (mountedRef.current) setSize(state.size)
      })
      .catch(() => {
        // 读不到就保持 default，菜单仍可点。
      })
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const frame = requestAnimationFrame(() => {
      menuRef.current
        ?.querySelector<HTMLButtonElement>('.widget-menu-item[aria-checked="true"]')
        ?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [menuOpen])

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (menuRef.current?.contains(target)) return
      if (menuButtonRef.current?.contains(target)) return
      setMenuOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const changeSize = async (next: WidgetSize, current: WidgetSize = size) => {
    setSize(next)
    setMenuOpen(false)
    try {
      const state = await window.polaris.widget.setSize(next)
      if (mountedRef.current) setSize(state.size)
    } catch {
      if (mountedRef.current) setSize(current)
    }
  }

  const toggleSizeMenu = () => {
    if (!menuOpen) {
      void window.polaris.widget
        .getState()
        .then((state) => {
          if (mountedRef.current) setSize(state.size)
        })
        .catch(() => {})
    }
    setMenuOpen((open) => !open)
  }

  const cycleSize = async () => {
    // 设置页可能刚改过尺寸；先取主进程的权威档位，再循环，避免从旧档起跳。
    let current = size
    try {
      current = (await window.polaris.widget.getState()).size
    } catch {
      // 读不到就按本地状态循环。
    }
    const index = WIDGET_SIZE_ORDER.indexOf(current)
    const next = WIDGET_SIZE_ORDER[(index + 1) % WIDGET_SIZE_ORDER.length]
    await changeSize(next, current)
  }

  const onHeaderDoubleClick = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button')) return
    void cycleSize()
  }

  const visibleTasks = useMemo(() => selectWidgetTasks(tasks, now), [tasks, now])
  const upcomingTasks = useMemo(() => selectUpcomingWidgetTasks(tasks, now, 3), [tasks, now])
  const progress = useMemo(() => widgetDayProgress(tasks, now), [tasks, now])
  const overdueCount = useMemo(
    () => visibleTasks.filter((task) => isWidgetTaskOverdue(task, now)).length,
    [visibleTasks, now]
  )
  const projectMap = useMemo(
    () => new Map(projects.map((project) => [project.id, project])),
    [projects]
  )
  const percent = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100)

  const complete = async (task: Task) => {
    if (busyId) return
    setBusyId(task.id)
    // 先摘掉行，完成动作读起来是即时的；失败时 load 会把权威列表拉回来。
    setTasks((current) => current.filter((item) => item.id !== task.id))
    try {
      await window.polaris.tasks.toggle(task.id, true)
      await load(true)
    } catch (completeError) {
      console.error('Failed to complete task from widget:', completeError)
      setError(true)
      await load(true)
    } finally {
      if (mountedRef.current) setBusyId(null)
    }
  }

  const openTask = (task: Task) => {
    void window.polaris.widget.openTask(task.id).catch((openError) => {
      console.error('Failed to open task from widget:', openError)
    })
  }

  const openApp = () => {
    void window.polaris.app.showMain().catch((openError) => {
      console.error('Failed to show main window:', openError)
    })
  }

  const openQuickAdd = () => {
    void window.polaris.app.showQuickAdd().catch((openError) => {
      console.error('Failed to open quick add from widget:', openError)
    })
  }

  const closeWidget = () => {
    void window.polaris.widget.setEnabled(false).catch((closeError) => {
      console.error('Failed to close widget:', closeError)
    })
  }

  const endDrag = useCallback(() => {
    if (!dragRef.current) return
    dragRef.current = false
    window.polaris.widget.dragEnd()
  }, [])

  const endResize = useCallback(() => {
    if (!resizeRef.current) return
    resizeRef.current = false
    window.polaris.widget.resizeEnd()
    // 松手吸附到最近档位后同步菜单里的当前尺寸。
    void window.polaris.widget
      .getState()
      .then((state) => {
        if (mountedRef.current) setSize(state.size)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    // 指针移出窗口后仍可能收不到 pointerup；全局兜底一次，避免主进程一直轮询。
    const endGestures = () => {
      endDrag()
      endResize()
    }
    window.addEventListener('pointerup', endGestures)
    window.addEventListener('pointercancel', endGestures)
    window.addEventListener('blur', endGestures)
    return () => {
      window.removeEventListener('pointerup', endGestures)
      window.removeEventListener('pointercancel', endGestures)
      window.removeEventListener('blur', endGestures)
    }
  }, [endDrag, endResize])

  const startDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    if ((event.target as HTMLElement).closest('button')) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = true
    window.polaris.widget.dragStart()
  }

  const startResize = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    resizeRef.current = true
    window.polaris.widget.resizeStart()
  }

  const hasAnyTask = visibleTasks.length > 0 || upcomingTasks.length > 0

  return (
    <div className="widget-shell" data-widget-ready={loading ? '0' : '1'}>
      <ThemeSync />
      <LocaleSync />
      <div className="widget-card">
        <header
          className="widget-head"
          onPointerDown={startDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
          onDoubleClick={onHeaderDoubleClick}
          title={t('widget.dragHint')}
        >
          <div className="widget-head-copy">
            <span className="widget-eyebrow">{formatHeaderDate(locale)}</span>
            <span className="widget-title-row">
              <span className="widget-title">{t('common.today')}</span>
              <span className="widget-count">{visibleTasks.length}</span>
              <span className="widget-count-unit">{t('widget.countUnit')}</span>
            </span>
            {progress.total > 0 && (
              <span
                className="widget-progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.done}
                aria-label={t('widget.progress', {
                  done: progress.done,
                  total: progress.total
                })}
              >
                <span className="widget-progress-fill" style={{ width: `${percent}%` }} />
              </span>
            )}
          </div>
          <div className="widget-actions">
            <button
              type="button"
              className="widget-icon"
              onClick={openQuickAdd}
              aria-label={t('widget.addTask')}
              title={t('widget.addTask')}
            >
              <Plus size={16} aria-hidden />
            </button>
            <button
              ref={menuButtonRef}
              type="button"
              className="widget-icon"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={t('settings.widgetSize')}
              title={t('settings.widgetSize')}
              onClick={toggleSizeMenu}
            >
              <DotsThree size={18} aria-hidden />
            </button>
            <button
              type="button"
              className="widget-icon"
              onClick={openApp}
              aria-label={t('widget.openApp')}
              title={t('widget.openApp')}
            >
              <ArrowSquareOut size={16} aria-hidden />
            </button>
            <button
              type="button"
              className="widget-icon"
              onClick={closeWidget}
              aria-label={t('widget.close')}
              title={t('widget.close')}
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        </header>

        {menuOpen && (
          <div
            ref={menuRef}
            className="widget-menu"
            role="menu"
            aria-label={t('settings.widgetSize')}
          >
            <div className="widget-menu-title">{t('settings.widgetSize')}</div>
            {WIDGET_SIZE_ORDER.map((option) => {
              const active = size === option
              return (
                <button
                  key={option}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  className={`widget-menu-item ${active ? 'is-active' : ''}`}
                  onClick={() => void changeSize(option)}
                >
                  <span>{t(WIDGET_SIZE_LABEL[option])}</span>
                  {active && <Check size={12} aria-hidden />}
                </button>
              )
            })}
          </div>
        )}

        <div className="widget-rule" />

        <div className="widget-list" role="list">
          {loading ? (
            <div className="widget-empty">{t('widget.loading')}</div>
          ) : error && !hasAnyTask ? (
            <div className="widget-empty widget-empty-error">
              <span>{t('widget.error')}</span>
              <button type="button" className="widget-retry" onClick={() => void load(true)}>
                {t('widget.retry')}
              </button>
            </div>
          ) : !hasAnyTask ? (
            <div className="widget-empty">
              <span className="widget-empty-title">{t('widget.empty')}</span>
              <span className="widget-empty-hint">{t('widget.emptyHint')}</span>
              <button type="button" className="widget-empty-action" onClick={openQuickAdd}>
                {t('widget.addTask')}
              </button>
            </div>
          ) : (
            <>
              {visibleTasks.map((task) => (
                <WidgetTaskRow
                  key={task.id}
                  task={task}
                  project={task.projectId ? projectMap.get(task.projectId) : undefined}
                  overdue={isWidgetTaskOverdue(task, now)}
                  busy={busyId === task.id}
                  locale={locale}
                  t={t}
                  onComplete={(item) => void complete(item)}
                  onOpen={openTask}
                />
              ))}
              {upcomingTasks.length > 0 && (
                <>
                  <div className="widget-section-label">{t('widget.upcoming')}</div>
                  {upcomingTasks.map((task) => (
                    <WidgetTaskRow
                      key={task.id}
                      task={task}
                      project={task.projectId ? projectMap.get(task.projectId) : undefined}
                      overdue={false}
                      busy={busyId === task.id}
                      locale={locale}
                      t={t}
                      onComplete={(item) => void complete(item)}
                      onOpen={openTask}
                    />
                  ))}
                </>
              )}
            </>
          )}
        </div>

        <footer className="widget-foot">
          <span className="widget-foot-meta">
            {t('widget.footerStats', {
              done: progress.done,
              total: progress.total,
              overdue: overdueCount
            })}
          </span>
          <button type="button" className="widget-open" onClick={openApp}>
            {t('widget.openApp')}
          </button>
        </footer>
      </div>
      <div
        className="widget-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('widget.resizeHint')}
        title={t('widget.resizeHint')}
        onPointerDown={startResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
      />
    </div>
  )
}