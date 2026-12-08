import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { AutoBackupItem, BackupSummary } from '@shared/types'
import { planBackupCleanup } from '@shared/backupPolicy'
import { useTaskStore } from '../stores/useTaskStore'
import { useFocusTrap } from '../lib/useFocusTrap'
import { useOverlayClose } from '../lib/useOverlayClose'
import { ConfirmDialog } from './ConfirmDialog'
import { useT, useLocale } from '../stores/useLocaleStore'

/** 备份行时间戳跟随界面语言；大小给人类可读单位，列表不解析文件内容。
    设置页网盘状态行与本对话框共用，导出复用不造第二份。 */
export function formatBackupWhen(mtimeMs: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(mtimeMs)
}

export function formatBackupSize(bytes: number): string {
  if (bytes <= 0) return '0 KB'
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / (1024 ** 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

type BackupListDialogProps = {
  items: AutoBackupItem[] | null
  loadError: string | null
  busy: boolean
  /** 导入/另存为/删除的反馈：与备份卡共用同一份状态，落对话框常驻槽可见。 */
  status: string | null
  error: string | null
  /** 导入进行期间的进度文案；没有动作在进行时为 null。 */
  progress: string | null
  /** 内容预览（按文件名）：有则行上显示任务数与附件数，没有则退回格式标签。 */
  summaries: Record<string, BackupSummary>
  /** 空间配额（字节，0 = 不限）：用来预告一键清理会删几份。 */
  quotaBytes: number
  /** 点某一行的「导入」：先由页面弹出预览确认，确认后才真正写入。 */
  onImport: (name: string) => void
  onCleanup: () => void
  onSaveAs: (name: string) => void
  onDelete: (name: string) => void
  onClose: () => void
}

// 自动备份管理对话框（用户拍板：列表从内联手风琴改模态，根除展开撑高抖动）。
// 复用 ConfirmDialog/UpdateDialog 范式：confirm-overlay 盖设置面板（80 > 70）、
// 焦点陷阱、Esc 在 React 根停传播只关自己、点外关闭。列表对话框内滚动不裁切，
// 设置面板几何全程不动。导入/另存语义不变（additive 合并 / 原生保存对话框），
// 文件名门禁仍由主进程 isAutoBackupFileName 把守；删除走同一门禁 + 对话框内
// 二次确认。周期 chips 已移到设置页的自动备份卡内，模态只留列表动作。
export function BackupListDialog({
  items,
  loadError,
  busy,
  status,
  error,
  progress,
  summaries,
  quotaBytes,
  onImport,
  onCleanup,
  onSaveAs,
  onDelete,
  onClose
}: BackupListDialogProps) {
  const t = useT()
  const locale = useLocale()
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const paletteOpen = useTaskStore((state) => state.paletteOpen)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [confirmCleanup, setConfirmCleanup] = useState(false)

  // 默认焦点落「关闭」：Enter 不会直接触发导入/删除。
  useFocusTrap(panelRef, !paletteOpen, closeRef)
  // 设置窗口的 Esc 兜底栈：焦点漏在对话框外时，窗口级 Esc 只关掉本对话框。
  useOverlayClose(!paletteOpen, onClose)

  // Ctrl+K 不触发 pointerdown，命令面板抢占时对话框自己让位。
  useEffect(() => {
    if (paletteOpen) onClose()
  }, [paletteOpen, onClose])

  const title = t('settings.autoBackupDialogTitle', { count: items?.length ?? 0 })
  // 一键清理的计划与主进程用同一个纯函数：这里只用来预告会删几份、释放多少。
  const cleanupPlan = useMemo(
    () => (items ? planBackupCleanup(items, quotaBytes) : []),
    [items, quotaBytes]
  )
  const usedBytes = items?.reduce((sum, item) => sum + item.sizeBytes, 0) ?? 0
  const cleanupBytes = items?.reduce(
    (sum, item) => (cleanupPlan.includes(item.name) ? sum + item.sizeBytes : sum),
    0
  ) ?? 0
  // 反馈槽常驻占位：默认落合并语义说明（单行 ellipsis + title 全文），
  // 导入/另存/删除/周期的结果替换进槽——对话框高度恒定，反馈不撑出第二段跳高。
  const slotText = error ?? status ?? progress ?? t('settings.autoBackupDesc')

  return (
    <motion.div
      className="confirm-overlay backup-dialog-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onMouseDown={onClose}
    >
      <motion.div
        className="confirm-panel backup-dialog-panel"
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: -14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -10, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 420, damping: 40 }}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          // React 在 root 分发，先于 window 监听器：在这里停住，
          // 设置面板的 window Esc 就不会抢去整面板关闭。
          event.preventDefault()
          event.stopPropagation()
          onClose()
        }}
      >
        <div className="backup-dialog-title">{title}</div>

        {loadError && (
          <div className="settings-error" role="alert">{loadError}</div>
        )}
        {items !== null && items.length === 0 && (
          <div className="settings-hint backup-dialog-empty">{t('settings.autoBackupEmpty')}</div>
        )}
        {/* 用量超过配额八成时才有可清理的：一行写明用量，并给出会删几份。 */}
        {cleanupPlan.length > 0 && (
          <div className="backup-dialog-cleanup" data-cleanup-plan={cleanupPlan.length}>
            <span className="backup-dialog-usage">
              {t('settings.autoBackupUsage', {
                used: formatBackupSize(usedBytes),
                quota: formatBackupSize(quotaBytes)
              })}
            </span>
            <button
              type="button"
              className="backup-btn backup-btn--small backup-cleanup-btn"
              disabled={busy}
              onClick={() => setConfirmCleanup(true)}
            >
              {t('settings.autoBackupCleanupPlan', { count: cleanupPlan.length })}
            </button>
          </div>
        )}
        {items !== null && items.length > 0 && (
          <ul className="auto-backup-list backup-dialog-list">
            {items.map((item) => {
              const summary = summaries[item.name]
              return (
                <li key={item.name} className="auto-backup-row" data-backup-name={item.name}>
                  <span className="auto-backup-when" title={item.name}>
                    {formatBackupWhen(item.mtimeMs, locale)}
                  </span>
                  <span className="auto-backup-size">{formatBackupSize(item.sizeBytes)}</span>
                  <span className="auto-backup-scope">
                    {summary
                      ? t('settings.backupSummary', {
                          tasks: summary.taskCount,
                          attachments: summary.attachmentCount
                        })
                      : item.name.endsWith('.zip')
                        ? t('settings.autoBackupFull')
                        : t('settings.autoBackupLegacy')}
                  </span>
                  <span className="auto-backup-row-actions">
                    <button
                      className="backup-btn backup-btn--small"
                      disabled={busy}
                      onClick={() => onImport(item.name)}
                    >
                      {t('settings.autoBackupImport')}
                    </button>
                    <button
                      className="backup-btn backup-btn--small"
                      disabled={busy}
                      onClick={() => onSaveAs(item.name)}
                    >
                      {t('settings.autoBackupSaveAs')}
                    </button>
                    <button
                      className="backup-btn backup-btn--small backup-btn--danger"
                      disabled={busy}
                      onClick={() => setConfirmDelete(item.name)}
                    >
                      {t('settings.autoBackupDelete')}
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
        )}

        <div
          className={`backup-dialog-slot ${error ? 'settings-error' : 'settings-hint'}`}
          role={error ? 'alert' : 'status'}
          title={slotText}
        >
          {slotText}
        </div>

        <div className="confirm-actions">
          <button ref={closeRef} className="detail-popover-action" onClick={onClose}>
            {t('settings.autoBackupClose')}
          </button>
        </div>

        {confirmDelete && (
          <ConfirmDialog
            message={t('settings.autoBackupDeleteConfirm')}
            confirmLabel={t('settings.autoBackupDelete')}
            onConfirm={() => {
              setConfirmDelete(null)
              onDelete(confirmDelete)
            }}
            onClose={() => setConfirmDelete(null)}
          />
        )}

        {confirmCleanup && cleanupPlan.length > 0 && (
          <ConfirmDialog
            message={t('settings.autoBackupCleanupConfirm', {
              count: cleanupPlan.length,
              size: formatBackupSize(cleanupBytes)
            })}
            confirmLabel={t('settings.autoBackupCleanup')}
            onConfirm={() => {
              setConfirmCleanup(false)
              onCleanup()
            }}
            onClose={() => setConfirmCleanup(false)}
          />
        )}
      </motion.div>
    </motion.div>
  )
}
