import { useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowUpDown, Check, MoreHorizontal } from './Icon'
import type { MessageKey } from '@shared/i18n'
import { useAnchoredPopover } from '../lib/useAnchoredPopover'
import { useT } from '../stores/useLocaleStore'
import { TASK_SORT_KEYS, useViewPrefsStore, type TaskSortKey } from '../stores/useViewPrefsStore'

// 任务视图头部的两个工具菜单：排序与视图设置。浮层词汇沿用矩阵菜单
//（锚定 + panel-bg + 行 hover），交互上用 aria-checked 的行内复选。

const SORT_LABELS: Record<TaskSortKey, MessageKey> = {
  due: 'views.sort.due',
  priority: 'views.sort.priority',
  created: 'views.sort.created',
  title: 'views.sort.title'
}

// 菜单开着时焦点被 Tab 带到别的控件：跟着收起。触发按钮本身除外——
// 点它要能 toggle 关闭，不能被 focusin 抢先关掉再重开。
function useMenuFocusGuard(
  open: boolean,
  popoverRef: RefObject<HTMLDivElement | null>,
  triggerRef: RefObject<HTMLButtonElement | null>,
  close: () => void
): void {
  useEffect(() => {
    if (!open) return
    const onFocusIn = (event: FocusEvent): void => {
      const target = event.target as Node | null
      if (popoverRef.current?.contains(target)) return
      if (triggerRef.current === target || triggerRef.current?.contains(target)) return
      close()
    }
    document.addEventListener('focusin', onFocusIn)
    return () => document.removeEventListener('focusin', onFocusIn)
  }, [open, popoverRef, triggerRef, close])
}

export function TaskSortMenu() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const sortKey = useViewPrefsStore((state) => state.sortKey)
  const setSortKey = useViewPrefsStore((state) => state.setSortKey)

  const { place, popoverRef } = useAnchoredPopover({
    active: open,
    anchorRef: triggerRef,
    width: 180,
    estimatedHeight: 160,
    outsideIgnoreSelector: '[data-view-sort]',
    onDismiss: () => setOpen(false),
    resetKey: open ? 'open' : null
  })

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => popoverRef.current?.focus(), 30)
    return () => window.clearTimeout(timer)
  }, [open, popoverRef])
  useMenuFocusGuard(open, popoverRef, triggerRef, () => setOpen(false))

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="view-tool-trigger"
        data-view-sort
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('views.sort.open')}
        title={t('views.sort.open')}
        onClick={() => setOpen((value) => !value)}
      >
        <ArrowUpDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={popoverRef}
          className="view-menu"
          role="dialog"
          aria-label={t('views.sort.open')}
          tabIndex={-1}
          style={{ top: place.top, left: place.left }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
            event.preventDefault()
            event.stopPropagation()
            setOpen(false)
            triggerRef.current?.focus()
          }}
        >
          <div className="view-menu-group">{t('views.sort.open')}</div>
          {TASK_SORT_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className={`view-menu-row${sortKey === key ? ' is-active' : ''}`}
              role="menuitemradio"
              aria-checked={sortKey === key}
              onClick={() => {
                setSortKey(key)
                setOpen(false)
                triggerRef.current?.focus()
              }}
            >
              <span className="view-menu-name">{t(SORT_LABELS[key])}</span>
              {sortKey === key && <Check size={13} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

type TaskViewSettingsMenuProps = {
  /** 「今天 / 即将到来」没有无期限任务，别放一个点了没反应的开关。 */
  showNoDueOption?: boolean
}

export function TaskViewSettingsMenu({ showNoDueOption = true }: TaskViewSettingsMenuProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const showCompleted = useViewPrefsStore((state) => state.showCompleted)
  const showNoDue = useViewPrefsStore((state) => state.showNoDue)
  const setShowCompleted = useViewPrefsStore((state) => state.setShowCompleted)
  const setShowNoDue = useViewPrefsStore((state) => state.setShowNoDue)

  const { place, popoverRef } = useAnchoredPopover({
    active: open,
    anchorRef: triggerRef,
    width: 180,
    estimatedHeight: 120,
    outsideIgnoreSelector: '[data-view-settings]',
    onDismiss: () => setOpen(false),
    resetKey: open ? 'open' : null
  })

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => popoverRef.current?.focus(), 30)
    return () => window.clearTimeout(timer)
  }, [open, popoverRef])
  useMenuFocusGuard(open, popoverRef, triggerRef, () => setOpen(false))

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="view-tool-trigger"
        data-view-settings
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('views.viewMenu.open')}
        title={t('views.viewMenu.open')}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreHorizontal size={15} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={popoverRef}
          className="view-menu"
          role="dialog"
          aria-label={t('views.viewMenu.open')}
          tabIndex={-1}
          style={{ top: place.top, left: place.left }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
            event.preventDefault()
            event.stopPropagation()
            setOpen(false)
            triggerRef.current?.focus()
          }}
        >
          <div className="view-menu-group">{t('views.viewMenu.open')}</div>
          <button
            type="button"
            className={`view-menu-row${showCompleted ? ' is-active' : ''}`}
            role="menuitemcheckbox"
            aria-checked={showCompleted}
            onClick={() => setShowCompleted(!showCompleted)}
          >
            <span className="view-menu-name">{t('views.viewMenu.showCompleted')}</span>
            {showCompleted && <Check size={13} aria-hidden="true" />}
          </button>
          {showNoDueOption && (
            <button
              type="button"
              className={`view-menu-row${showNoDue ? ' is-active' : ''}`}
              role="menuitemcheckbox"
              aria-checked={showNoDue}
              onClick={() => setShowNoDue(!showNoDue)}
            >
              <span className="view-menu-name">{t('views.viewMenu.showNoDue')}</span>
              {showNoDue && <Check size={13} aria-hidden="true" />}
            </button>
          )}
        </div>
      )}
    </>
  )
}