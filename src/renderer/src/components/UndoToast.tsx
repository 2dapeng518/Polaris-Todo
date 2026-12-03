import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Repeat2, Trash2, TriangleAlert, X } from './Icon'
import { useTaskStore } from '../stores/useTaskStore'
import { useShortcutKeys } from '../stores/useShortcutsStore'
import { displayKeys, eventMatchesKeys } from '../lib/shortcuts'
import { hasOpenOverlay } from '../lib/useOverlayClose'
import { formatDue } from '../lib/dates'
import { useLocale, useT } from '../stores/useLocaleStore'

const DISMISS_AFTER = 6000

export function UndoToast() {
  const t = useT()
  const locale = useLocale()
  const pending = useTaskStore((state) => state.pendingDeletion)
  const notice = useTaskStore((state) => state.notice)
  const storageError = useTaskStore((state) => state.storageError)
  const undoDelete = useTaskStore((state) => state.undoDelete)
  const undoKeys = useShortcutKeys('undo')
  const clearPendingDeletion = useTaskStore((state) => state.clearPendingDeletion)
  const clearNotice = useTaskStore((state) => state.clearNotice)
  const clearStorageError = useTaskStore((state) => state.clearStorageError)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    setPaused(false)
  }, [pending])

  useEffect(() => {
    if (!pending || pending.length === 0 || paused) return
    const timer = window.setTimeout(() => clearPendingDeletion(), DISMISS_AFTER)
    return () => window.clearTimeout(timer)
  }, [pending, paused, clearPendingDeletion])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => clearNotice(), DISMISS_AFTER)
    return () => window.clearTimeout(timer)
  }, [notice, clearNotice])

  useEffect(() => {
    if (!pending || pending.length === 0) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!eventMatchesKeys(event, undoKeys)) return
      // 破坏性确认弹窗开着时不响应撤销：否则被确认的行会被悄悄恢复，
      // 确认按钮变成静默空操作。项目删除确认在组件局部状态里，不在
      // trashConfirm，必须走统一的浮层栈。
      if (useTaskStore.getState().trashConfirm || hasOpenOverlay()) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, [contenteditable="true"]')) return
      event.preventDefault()
      void undoDelete()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pending, undoDelete, undoKeys])

  return (
    <div className="toast-region" aria-live="polite" aria-atomic="false">
      <AnimatePresence mode="popLayout">
        {/* 写失败不自动消失：要么用户明确关闭，要么下一次成功读写把它清掉。
            与撤销/重复提示并列堆叠，不抢单槽位——撤销失败时两者同时在场。 */}
        {storageError ? (
          <motion.div
            key={`storage-error-${storageError}`}
            className="toast toast-error"
            role="alert"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 40 }}
          >
            <TriangleAlert size={14} aria-hidden="true" />
            <span className="toast-message">{t(storageError)}</span>
            <button
              className="toast-dismiss"
              onClick={clearStorageError}
              aria-label={t('common.dismiss')}
            >
              <X size={12} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </motion.div>
        ) : null}
        {pending && pending.length > 0 ? (
          <motion.div
            key={`undo-${pending[0].id}-${pending.length}`}
            className="toast"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 40 }}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setPaused(false)
              }
            }}
          >
            <Trash2 size={14} aria-hidden="true" />
            <span className="toast-message">
              {pending.length > 1
                ? t('views.toast.deletedMany', { count: pending.length })
                : t('views.toast.deleted', { title: pending[0].title })}
            </span>
            <kbd className="toast-key">{displayKeys(undoKeys)}</kbd>
            <button className="toast-action" onClick={() => void undoDelete()}>
              {t('common.undo')}
            </button>
          </motion.div>
        ) : notice ? (
          <motion.div
            key={`notice-${notice.dueAt}`}
            className="toast"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 40 }}
          >
            <Repeat2 size={14} aria-hidden="true" />
            <span className="toast-message">
              {t('views.toast.recurrence', { date: formatDue(notice.dueAt, locale) })}
            </span>
            <button
              className="toast-dismiss"
              onClick={clearNotice}
              aria-label={t('common.dismiss')}
            >
              <X size={12} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}