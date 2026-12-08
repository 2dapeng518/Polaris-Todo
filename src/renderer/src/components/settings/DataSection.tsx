import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence } from 'motion/react'
import type {
  AutoBackupFailure,
  AutoBackupItem,
  BackupProgress,
  BackupSettings,
  BackupSummary,
  DataLocationState
} from '@shared/types'
import { planBackupCleanup } from '@shared/backupPolicy'
import { defaultKeysFor, type AppShortcutId } from '@shared/shortcuts'
import { Check, Copy, InfinityIcon } from '../Icon'
import { ConfirmDialog } from '../ConfirmDialog'
import { BackupListDialog, formatBackupSize } from '../BackupListDialog'
import { useLocale, useLocaleStore, useT } from '../../stores/useLocaleStore'
import { useShortcutsStore } from '../../stores/useShortcutsStore'
import { useThemeStore } from '../../stores/useThemeStore'
import { formatCompletedAt } from '../../lib/dates'
import { SettingsRow } from './SettingsRow'

// 反馈按动作归到对应的卡：状态行贴着触发它的按钮，而不是整页共用一条。
type BackupAction = 'backup' | 'csv' | 'ics' | 'autobackup' | 'dataloc'
type BusyAction =
  | 'export'
  | 'import'
  | 'csv'
  | 'ics'
  | 'backup-now'
  | 'dialog-import'
  | 'dialog-save'
  | 'dialog-delete'
  | 'dialog-cleanup'

// 待确认的导入：文件导入与备份列表导入共用一个确认框，确认后才真正写入。
type PendingImport =
  | { kind: 'file'; path: string; summary: BackupSummary | null }
  | { kind: 'auto'; name: string; summary: BackupSummary | null }

// 占宽文案槽：外层按候选串里最宽的一条占位，可见文本叠在同一格上。
// 忙闲文案 / 数字位数变化只换字不换宽——按钮和邻居都不会横移。
function StackedText({ reserve, children }: { reserve: string[]; children: string }) {
  const text = children
  return (
    <span className="label-stack" aria-hidden="true">
      {[...new Set([...reserve, text])].map((candidate) => (
        <span
          key={candidate}
          className={`label-stack-item${candidate === text ? ' is-on' : ''}`}
        >
          {candidate}
        </span>
      ))}
    </span>
  )
}

const INTERVAL_CHOICES = [0, 12, 24, 72, 168] as const
const GIB = 1024 ** 3
const QUOTA_DEFAULT_GB = 30
const QUOTA_MIN_GB = 1
const QUOTA_MAX_GB = 200

// 「数据与备份」：备份与导出（ZIP 行 + CSV / ICS 行）、自动备份、数据存放位置，
// 三个模块各一张卡。卡底各有一枚常驻反馈槽（一行高度永远占住），忙闲文案走
// 占宽叠层——任何状态切换都不改变卡片高度与按钮宽度，下方卡片纹丝不动。
export function DataSection() {
  const t = useT()
  const locale = useLocale()
  const [backupBusy, setBackupBusy] = useState(false)
  const [busyAction, setBusyAction] = useState<BusyAction | null>(null)
  const [backupAction, setBackupAction] = useState<BackupAction | null>(null)
  const [backupStatus, setBackupStatus] = useState<string | null>(null)
  const [backupError, setBackupError] = useState<string | null>(null)
  // 模态自己的反馈槽：页面卡里的周期/动作状态不再被对话框借走，关模态后也不会
  // 把「导入完成」挂到错误的卡片下面。
  const [dialogStatus, setDialogStatus] = useState<string | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  // 自动备份管理对话框：列表住对话框；周期 chips 在卡面，即点即存。
  const [backupDialogOpen, setBackupDialogOpen] = useState(false)
  const [autoBackups, setAutoBackups] = useState<AutoBackupItem[] | null>(null)
  const [autoBackupError, setAutoBackupError] = useState<string | null>(null)
  const [backupInterval, setBackupInterval] = useState(24)
  const [intervalBusy, setIntervalBusy] = useState(false)
  // 自动备份空间软配额：本地拖动即时动画，松手/失焦才落库。
  const [quotaBytes, setQuotaBytes] = useState(QUOTA_DEFAULT_GB * GIB)
  const quotaPersistSeq = useRef(0)
  // 数据存放位置：offered 待确认（复制/采用二选一弹框）；pendingRestart 只存在到重启。
  const [dataLoc, setDataLoc] = useState<DataLocationState>({
    path: '',
    defaultPath: '',
    isCustom: false,
    pendingRestart: false
  })
  const [dataLocBusy, setDataLocBusy] = useState(false)
  const [dataLocConfirm, setDataLocConfirm] = useState<'copy' | 'adopt' | 'reset' | null>(null)
  const [pathCopied, setPathCopied] = useState(false)
  // 备份内容预览（按文件名）：打开备份列表时逐份只读清单，行上显示任务数与附件数。
  const [backupSummaries, setBackupSummaries] = useState<Record<string, BackupSummary>>({})
  // 自动备份最近一次失败的记录：有就在卡头用警告色替掉副标题，成功写入后主进程清除。
  const [lastBackupFailure, setLastBackupFailure] = useState<AutoBackupFailure | null>(null)
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null)
  const [includeSettings, setIncludeSettings] = useState(true)
  // 导入 / 导出进度：主进程推送，只在动作进行期间有值。
  const [backupProgress, setBackupProgress] = useState<BackupProgress | null>(null)
  // 卸载清理读最新值：离开本页时待确认的 offer 要撤销，闭包里的旧 state 不够新。
  const dataLocConfirmRef = useRef(dataLocConfirm)
  dataLocConfirmRef.current = dataLocConfirm

  const resetFeedback = () => {
    setBackupStatus(null)
    setBackupError(null)
  }

  // 页面动作统一入口：设置动作归属、busy 粒度与「正在做哪件」的按钮文案。
  const beginAction = (action: BackupAction, busy: BusyAction | null) => {
    setBackupAction(action)
    setBusyAction(busy)
    setBackupBusy(busy !== null)
    setBackupProgress(null)
    resetFeedback()
  }

  const finishAction = () => {
    setBackupBusy(false)
    setBusyAction(null)
    setBackupProgress(null)
  }

  // 模态动作：busy 门与动作归属照旧，但状态只落对话框自己的槽，不动页面卡。
  const beginDialogAction = (busy: BusyAction) => {
    setBackupAction('autobackup')
    setBusyAction(busy)
    setBackupBusy(true)
    setBackupProgress(null)
    setDialogStatus(null)
    setDialogError(null)
  }

  // 导入 / 导出进行期间的进度文案，落对应卡的常驻反馈槽（不另起一行，卡高不变）。
  const progressText = (kinds: BackupAction[]): string | null => {
    if (!backupBusy || !backupProgress || !busyAction || !kinds.includes(backupAction ?? 'backup')) {
      return null
    }
    const percent =
      backupProgress.total > 0
        ? Math.min(100, Math.round((backupProgress.done / backupProgress.total) * 100))
        : 100
    const key =
      busyAction === 'export'
        ? 'settings.backupProgressExport'
        : busyAction === 'backup-now'
          ? 'settings.backupProgressNow'
          : 'settings.backupProgressImport'
    return t(key, { percent })
  }

  const loadAutoBackups = async (): Promise<AutoBackupItem[]> => {
    setAutoBackupError(null)
    try {
      const result = await window.polaris.backups.list()
      if (result.ok && result.items) {
        setAutoBackups(result.items)
        setLastBackupFailure(result.lastFailure ?? null)
        return result.items
      }
      setAutoBackupError(t('settings.autoBackupLoadFailed', { error: result.error ?? '' }))
    } catch (error) {
      setAutoBackupError(t('settings.autoBackupLoadFailed', { error: String(error) }))
    }
    return []
  }

  // 逐份只读清单给出预览（不解压附件）。只在打开备份列表时做——进页面列备份
  // 仍然只读元数据，保持廉价；哪一份读不了就不显示计数。
  const inspectBackups = async (items: AutoBackupItem[]): Promise<void> => {
    await Promise.all(
      items.map(async (item) => {
        try {
          const result = await window.polaris.backups.inspect(item.name)
          if (result.ok && result.summary) {
            setBackupSummaries((current) => ({ ...current, [item.name]: result.summary as BackupSummary }))
          }
        } catch {
          // 读不到清单的备份：行上退回「含附件 / 旧版」标签。
        }
      })
    )
  }

  useEffect(() => {
    // 固定行计数：进页面即取一次列表（廉价元数据 IPC），「共 N 份」第一时间上屏；
    // 失败在卡面报出来，不再静默退化成通用描述。
    void loadAutoBackups()
    void window.polaris.backups
      .getInterval()
      .then((hours) => setBackupInterval(hours))
      .catch(() => {})
    void window.polaris.backups
      .getQuota()
      .then((bytes) => setQuotaBytes(bytes))
      .catch(() => {})

    window.polaris.dataLocation
      .getState()
      .then((value) => setDataLoc(value))
      .catch((error) => setDataLoc((current) => ({ ...current, error: String(error) })))

    // 导入 / 导出进度由主进程推送（backup:progress）；离开本页时取消订阅。
    const offProgress = window.polaris.backups.onProgress((progress) => setBackupProgress(progress))

    return () => {
      offProgress()
      // 离开本页（切分类/关窗口）时待确认的目录 offer 一并撤销，主进程不残留状态。
      if (dataLocConfirmRef.current) void window.polaris.dataLocation.cancel()
    }
  }, [])

  // 数据存放位置状态行：pendingRestart > 错误 > 路径（默认位置由标签说明）。
  const dataLocDesc = dataLoc.pendingRestart
    ? t('settings.dataLocationPending')
    : dataLoc.error
      ? dataLoc.error
      : dataLoc.path
  const dataLocTag = dataLoc.isCustom
    ? t('settings.dataLocationCustom')
    : t('settings.dataLocationDefaultTag')

  const handleExport = async () => {
    beginAction('backup', 'export')
    try {
      const result = await window.polaris.data.export()
      if (result.saved) setBackupStatus(t('settings.exported'))
      else if (result.error) setBackupError(t('settings.exportFailed', { error: result.error }))
    } catch (error) {
      setBackupError(t('settings.exportFailed', { error: String(error) }))
    } finally {
      finishAction()
    }
  }

  const importDoneText = (result: {
    projectsImported?: number
    projectsSkipped?: number
    tasksImported?: number
    tasksSkipped?: number
    subtasksImported?: number
    subtasksSkipped?: number
    attachmentsImported?: number
    attachmentsSkipped?: number
    attachmentsMissing?: number
  }): string =>
    t('settings.importDone', {
      tasks: result.tasksImported ?? 0,
      tasksSkipped: result.tasksSkipped ?? 0,
      projects: result.projectsImported ?? 0,
      projectsSkipped: result.projectsSkipped ?? 0,
      subtasks: result.subtasksImported ?? 0,
      subtasksSkipped: result.subtasksSkipped ?? 0,
      attachments: result.attachmentsImported ?? 0,
      attachmentsSkipped: result.attachmentsSkipped ?? 0,
      attachmentsMissing: result.attachmentsMissing ?? 0
    })

  // 套用备份里的应用设置：设置窗口拥有全局设置，逐项走各自的通道（每个通道都会
  // 再校验一次）。快捷键以备份为准——备份里没有的覆盖项改回默认，结果才与备份
  // 一致。数据已经导入之后才执行，所以这里出的任何错都不算导入失败。
  const applyBackupSettings = async (settings: BackupSettings): Promise<void> => {
    const api = window.polaris
    if (settings.theme) useThemeStore.getState().setTheme(settings.theme)
    if (settings.locale) useLocaleStore.getState().setLocale(settings.locale)
    if (settings.shortcuts) {
      for (const id of Object.keys(await api.app.getShortcuts())) {
        if (!(id in settings.shortcuts)) {
          await useShortcutsStore.getState().setBinding(id as AppShortcutId, defaultKeysFor(id as AppShortcutId))
        }
      }
      for (const [id, keys] of Object.entries(settings.shortcuts)) {
        await useShortcutsStore.getState().setBinding(id as AppShortcutId, keys)
      }
    }
    if (settings.closeToTray !== undefined) await api.app.setCloseToTray(settings.closeToTray)
    if (settings.globalHotkey) {
      await api.app.setGlobalHotkey(settings.globalHotkey.enabled)
      if (settings.globalHotkey.accelerator) {
        await api.app.setGlobalHotkeyAccelerator(settings.globalHotkey.accelerator)
      }
    }
    if (settings.autoBackupIntervalHours !== undefined) {
      setBackupInterval(await api.backups.setInterval(settings.autoBackupIntervalHours))
    }
    if (settings.autoBackupQuotaBytes !== undefined) {
      setQuotaBytes(await api.backups.setQuota(settings.autoBackupQuotaBytes))
    }
    if (settings.widget) {
      if (settings.widget.size) await api.widget.setSize(settings.widget.size)
      await api.widget.setEnabled(settings.widget.enabled)
    }
  }

  // 导入分两步：先选文件并看预览（任务数 / 附件数 / 是否带应用设置），确认后才写入。
  const handleImport = async () => {
    beginAction('backup', 'import')
    try {
      const picked = await window.polaris.data.pickBackup()
      if (picked.canceled) return
      if (picked.error) {
        setBackupError(t('settings.importFailed', { error: picked.error }))
        return
      }
      setPendingImport({ kind: 'file', path: picked.path, summary: picked.summary ?? null })
    } catch (error) {
      setBackupError(t('settings.importFailed', { error: String(error) }))
    } finally {
      finishAction()
    }
  }

  // 确认后的真正导入：文件导入的反馈落页面卡，备份列表导入的反馈落对话框。
  const runPendingImport = async (): Promise<void> => {
    if (!pendingImport) return
    const target = pendingImport
    setPendingImport(null)
    const fromDialog = target.kind === 'auto'
    if (fromDialog) beginDialogAction('dialog-import')
    else beginAction('backup', 'import')
    try {
      const result =
        target.kind === 'file'
          ? await window.polaris.data.importBackup(target.path, { includeSettings: includeSettings })
          : await window.polaris.backups.import(target.name, { includeSettings: includeSettings })
      if (result.ok) {
        let text = importDoneText(result)
        if (result.settings) {
          try {
            await applyBackupSettings(result.settings)
            text += t('settings.importDoneSettings')
          } catch {
            text += t('settings.importSettingsFailed')
          }
        }
        if (fromDialog) setDialogStatus(text)
        else setBackupStatus(text)
        await loadAutoBackups()
      } else if (result.error) {
        const failed = t('settings.importFailed', { error: result.error })
        if (fromDialog) setDialogError(failed)
        else setBackupError(failed)
      }
    } catch (error) {
      const failed = t('settings.importFailed', { error: String(error) })
      if (fromDialog) setDialogError(failed)
      else setBackupError(failed)
    } finally {
      finishAction()
    }
  }

  // CSV 导出：独立成钮（导入 CSV 功能已移除）；反馈落本卡状态行。
  const handleExportCsv = async () => {
    beginAction('csv', 'csv')
    try {
      const result = await window.polaris.data.exportCsv()
      if (result.saved) setBackupStatus(t('settings.csvExported'))
      else if (result.error) setBackupError(t('settings.csvExportFailed', { error: result.error }))
    } catch (error) {
      setBackupError(t('settings.csvExportFailed', { error: String(error) }))
    } finally {
      finishAction()
    }
  }

  // ICS 导出（P4.2）：RFC 5545 日历单向出口；反馈同本卡状态行。
  const handleExportIcs = async () => {
    beginAction('ics', 'ics')
    try {
      const result = await window.polaris.data.exportIcs()
      if (result.saved) setBackupStatus(t('settings.icsExported'))
      else if (result.error) setBackupError(t('settings.icsExportFailed', { error: result.error }))
    } catch (error) {
      setBackupError(t('settings.icsExportFailed', { error: String(error) }))
    } finally {
      finishAction()
    }
  }

  // 立即备份：不看周期，直接往自动备份目录写一份完整 ZIP。主进程在达到空间
  // 配额时会拒绝并说明原因——这里照实落进卡底的反馈槽，不伪装成功。
  const handleBackupNow = async () => {
    beginAction('autobackup', 'backup-now')
    try {
      const result = await window.polaris.backups.runNow()
      if (result.ok) {
        setBackupStatus(t('settings.backupNowDone', { size: formatBackupSize(result.sizeBytes) }))
        await loadAutoBackups()
      } else if (result.reason === 'quota') {
        setBackupError(t('settings.backupNowQuota'))
      } else {
        setBackupError(t('settings.backupNowFailed', { error: result.error ?? '' }))
      }
    } catch (error) {
      setBackupError(t('settings.backupNowFailed', { error: String(error) }))
    } finally {
      finishAction()
    }
  }

  // 先取列表再开模态：本地 IPC 毫秒级，对话框带着数据打开，没有「先开
  // 空壳、行随后弹出」的两段式跳高。每次打开都重读——目录可能被外部改动
  // （数据目录里删文件、新一轮自动备份），拿旧缓存会渲染幽灵行；缓存只供
  // 固定行计数展示。顺手清掉本页旧反馈，对话框反馈槽从干净态开始。
  const openBackupDialog = async () => {
    setDialogStatus(null)
    setDialogError(null)
    const items = await loadAutoBackups()
    void inspectBackups(items)
    void window.polaris.backups
      .getInterval()
      .then((hours) => setBackupInterval(hours))
      .catch(() => {})
    void window.polaris.backups
      .getQuota()
      .then((bytes) => setQuotaBytes(bytes))
      .catch(() => {})
    setBackupDialogOpen(true)
  }

  const handleAutoBackupSaveAs = async (name: string) => {
    beginDialogAction('dialog-save')
    try {
      const result = await window.polaris.backups.saveAs(name)
      if (result.saved) setDialogStatus(t('settings.autoBackupSavedAs'))
      else if (result.error) setDialogError(t('settings.exportFailed', { error: result.error }))
    } catch (error) {
      setDialogError(t('settings.exportFailed', { error: String(error) }))
    } finally {
      finishAction()
    }
  }

  // 周期即点即存：meta 落库后回读生效值；保存期间锁住 chips，避免连点竞态。
  const handleBackupIntervalChange = async (hours: number) => {
    if (intervalBusy) return
    setBackupAction('autobackup')
    resetFeedback()
    setBackupInterval(hours)
    setIntervalBusy(true)
    try {
      const stored = await window.polaris.backups.setInterval(hours)
      setBackupInterval(stored)
      setBackupStatus(t('settings.autoBackupIntervalSaved'))
    } catch (error) {
      setBackupError(t('settings.autoBackupIntervalFailed', { error: String(error) }))
    } finally {
      setIntervalBusy(false)
    }
  }

  // 删除是破坏性动作：确认框在对话框内二次把关，这里只做落盘与反馈；
  // 成功后重读列表（行数与固定行计数同步刷新）。
  const handleAutoBackupDelete = async (name: string) => {
    beginDialogAction('dialog-delete')
    try {
      const result = await window.polaris.backups.delete(name)
      if (result.deleted) {
        setDialogStatus(t('settings.autoBackupDeleted'))
        await loadAutoBackups()
      } else if (result.error) {
        setDialogError(t('settings.autoBackupDeleteFailed', { error: result.error }))
      }
    } catch (error) {
      setDialogError(t('settings.autoBackupDeleteFailed', { error: String(error) }))
    } finally {
      finishAction()
    }
  }

  // 一键清理：主进程按同一个纯函数重算计划并执行，这里只收结果、刷新列表。
  const handleAutoBackupCleanup = async () => {
    beginDialogAction('dialog-cleanup')
    try {
      const result = await window.polaris.backups.cleanup()
      if (result.ok) {
        setDialogStatus(
          result.deleted > 0
            ? t('settings.autoBackupCleaned', {
                count: result.deleted,
                size: formatBackupSize(result.freedBytes)
              })
            : t('settings.autoBackupNothingToClean')
        )
        await loadAutoBackups()
      } else if (result.error) {
        setDialogError(t('settings.autoBackupCleanupFailed', { error: result.error }))
      }
    } catch (error) {
      setDialogError(t('settings.autoBackupCleanupFailed', { error: String(error) }))
    } finally {
      finishAction()
    }
  }

  const handleOpenDataDir = async () => {
    setBackupAction('dataloc')
    resetFeedback()
    try {
      const result = await window.polaris.backups.openDataDir()
      // harness 门控返回 opened:false 且无 error——不是失败，不弹文案。
      if (!result.opened && result.error) {
        setBackupError(t('settings.openDataDirFailed', { error: result.error }))
      }
    } catch (error) {
      setBackupError(t('settings.openDataDirFailed', { error: String(error) }))
    }
  }

  // 数据存放位置：set 只拿 offer（原生对话框），确认后 apply（迁移/采用 + 重启）。
  const chooseDataLocation = async () => {
    if (dataLocBusy) return
    setDataLocBusy(true)
    try {
      const next = await window.polaris.dataLocation.set()
      setDataLoc(next)
      if (next.offered) setDataLocConfirm(next.offeredAdopt ? 'adopt' : 'copy')
    } catch (error) {
      setDataLoc((current) => ({ ...current, error: String(error) }))
    } finally {
      setDataLocBusy(false)
    }
  }

  // 取消确认框：清空主进程 offer，不落任何盘。
  const cancelDataLocation = () => {
    setDataLocConfirm(null)
    void window.polaris.dataLocation.cancel().then((next) => setDataLoc(next))
  }

  const confirmDataLocation = async () => {
    setDataLocConfirm(null)
    setDataLocBusy(true)
    try {
      setDataLoc(await window.polaris.dataLocation.apply())
    } catch (error) {
      setDataLoc((current) => ({ ...current, error: String(error) }))
    } finally {
      setDataLocBusy(false)
    }
  }

  const copyDataPath = async () => {
    if (!dataLoc.path) return
    try {
      await navigator.clipboard.writeText(dataLoc.path)
      setPathCopied(true)
      window.setTimeout(() => setPathCopied(false), 2000)
    } catch {
      // 剪贴板不可用时保留路径可读，不额外弹错。
    }
  }

  const confirmResetDataLocation = async () => {
    setDataLocConfirm(null)
    setDataLocBusy(true)
    try {
      setDataLoc(await window.polaris.dataLocation.reset())
    } catch (error) {
      setDataLoc((current) => ({ ...current, error: String(error) }))
    } finally {
      setDataLocBusy(false)
    }
  }

  const intervalLabelFor = (hours: number): string =>
    hours === 0
      ? t('settings.autoBackupIntervalOff')
      : hours === 12
        ? t('settings.autoBackupInterval12')
        : hours === 24
          ? t('settings.autoBackupInterval24')
          : hours === 72
            ? t('settings.autoBackupInterval72')
            : t('settings.autoBackupInterval168')
  const intervalLabel = intervalLabelFor(backupInterval)
  const intervalShortLabelFor = (hours: number): string =>
    hours === 0
      ? t('settings.autoBackupIntervalOffShort')
      : hours === 12
        ? t('settings.autoBackupInterval12Short')
        : hours === 24
          ? t('settings.autoBackupInterval24Short')
          : hours === 72
            ? t('settings.autoBackupInterval72Short')
            : t('settings.autoBackupInterval168Short')
  const autoBackupTitle = t('settings.backupCardTitle')
  const latestBackup = autoBackups?.[0]
  const latestBackupTime = latestBackup
    ? formatCompletedAt(new Date(latestBackup.mtimeMs).toISOString(), locale)
    : null
  const autoBackupMeta =
    autoBackups === null
      ? t('settings.autoBackupLoading')
      : backupInterval === 0
        ? t('settings.autoBackupOffMeta')
        : latestBackupTime
          ? t('settings.autoBackupMetaCount', {
              count: autoBackups.length,
              time: latestBackupTime
            })
          : t('settings.autoBackupMetaEmpty', { interval: intervalLabel })

  const autoBackupUsage =
    autoBackups?.reduce((sum, item) => sum + item.sizeBytes, 0) ?? 0
  const quotaGB = Math.min(
    QUOTA_MAX_GB,
    Math.max(QUOTA_MIN_GB, Math.round(quotaBytes / GIB))
  )
  const quotaRatio = quotaBytes > 0 ? autoBackupUsage / quotaBytes : 0
  const quotaState =
    quotaBytes === 0 ? 'unlimited' : quotaRatio >= 1 ? 'limit' : quotaRatio >= 0.8 ? 'warning' : 'ok'
  const quotaPercent = Math.round(quotaRatio * 100)
  const quotaFill = quotaBytes === 0 ? 0 : Math.min(100, quotaRatio * 100)
  // 滑块左段的 accent 填充按拇指位置走：让「可拖的控件」与上方纯示态的
  // 用量条一眼分开（双条分工契约）。
  const quotaThumbPct =
    ((quotaGB - QUOTA_MIN_GB) / (QUOTA_MAX_GB - QUOTA_MIN_GB)) * 100
  const quotaSliderStyle = { '--quota-fill': `${quotaThumbPct}%` } as CSSProperties
  // 用量读数：有限额时「已用 + 占比」，接近上限 / 已暂停时占比换成状态短句
  // （整句由 .backup-space 的状态类染色）；不限配额时没有占比，只说已用量。
  const usageSize = formatBackupSize(autoBackupUsage)
  const quotaUsageText =
    quotaBytes === 0
      ? t('settings.backupSpaceUsedOnly', { used: usageSize })
      : t('settings.backupSpaceMeter', {
          used: usageSize,
          detail:
            quotaState === 'limit'
              ? t('settings.backupSpacePausedShort')
              : quotaState === 'warning'
                ? t('settings.backupSpaceNear')
                : `${quotaPercent}%`
        })
  const quotaUsageTitle =
    quotaState === 'limit'
      ? t('settings.backupSpacePaused')
      : quotaState === 'warning'
        ? t('settings.backupSpaceWarning')
        : undefined
  // 自动备份失败记录 → 一行警告（单行省略，全文进 title），替掉副标题、不增高。
  const backupFailureText = lastBackupFailure
    ? t('settings.autoBackupFailedMeta', {
        time: formatCompletedAt(new Date(lastBackupFailure.at).toISOString(), locale),
        message: lastBackupFailure.message
      })
    : null

  const persistQuota = async (bytes: number): Promise<void> => {
    const seq = ++quotaPersistSeq.current
    try {
      const stored = await window.polaris.backups.setQuota(bytes)
      if (seq === quotaPersistSeq.current) {
        setQuotaBytes(stored)
        setAutoBackupError(null)
      }
    } catch (error) {
      setAutoBackupError(t('settings.backupQuotaFailed', { error: String(error) }))
    }
  }

  const commitQuotaInput = (event: { currentTarget: HTMLInputElement }): void => {
    const next = Number(event.currentTarget.value) * GIB
    setQuotaBytes(next)
    void persistQuota(next)
  }

  const toggleQuotaUnlimited = (): void => {
    const next = quotaBytes === 0 ? QUOTA_DEFAULT_GB * GIB : 0
    setQuotaBytes(next)
    void persistQuota(next)
  }

  // 卡片底部常驻反馈槽：一行高度永远留着（空槽无字），文案进槽、被下个动作
  // 清空都不改变卡高——下面的卡片纹丝不动。命中动作时才挂 data-backup-feedback
  // 与 role，供读屏与冒烟定位；超长走省略号，完整文案在 title。模态自己的
  // 状态走 dialogStatus/dialogError，开/关模态不动页面。
  const feedbackSlot = (kinds: BackupAction[]) => {
    const active = backupAction && kinds.includes(backupAction) ? backupAction : null
    // 忙碌期间落进度文案（不另起一行，卡高不变）；做完换成结果文案。
    const text = active ? (backupError ?? backupStatus ?? progressText(kinds)) : null
    const isError = Boolean(active && backupError)
    return (
      <div
        className={`backup-feedback${isError ? ' is-error' : ''}`}
        data-backup-feedback={text && active ? active : undefined}
        role={text ? (isError ? 'alert' : 'status') : undefined}
        title={text ?? undefined}
      >
        {text}
      </div>
    )
  }

  return (
    <>
      {/* 备份：一张卡管所有备份相关的事。顶部是自动备份的状态与两个动作（立即
          备份 / 查看备份…），中间是周期 / 用量 / 配额，底部一行是手动备份与恢复
          （导出到指定位置 / 导入）。手动的和自动的挨在一起，两个「现在就备份」、
          两个导入入口的区别一眼可辨；卡底一枚常驻槽，data-backup-feedback 随动作换值。 */}
      <section className="settings-card" aria-labelledby="data-auto-backup-title">
        <SettingsRow
          titleId="data-auto-backup-title"
          title={autoBackupTitle}
          desc={
            autoBackupError ? (
              autoBackupError
            ) : backupFailureText ? (
              <span className="auto-backup-failure" title={backupFailureText}>
                {backupFailureText}
              </span>
            ) : (
              autoBackupMeta
            )
          }
          alert={Boolean(autoBackupError || backupFailureText)}
        >
          <div className="settings-row-actions">
            <button
              className={`backup-btn backup-btn--small auto-backup-now ${
                busyAction === 'backup-now' ? 'is-busy' : ''
              }`}
              disabled={backupBusy}
              aria-busy={busyAction === 'backup-now'}
              aria-label={
                busyAction === 'backup-now'
                  ? t('settings.backupNowBusy')
                  : t('settings.backupNow')
              }
              onClick={() => void handleBackupNow()}
            >
              <StackedText reserve={[t('settings.backupNow'), t('settings.backupNowBusy')]}>
                {busyAction === 'backup-now'
                  ? t('settings.backupNowBusy')
                  : t('settings.backupNow')}
              </StackedText>
            </button>
            <button
              className="backup-btn backup-btn--small auto-backup-manage"
              aria-haspopup="dialog"
              title={t('settings.autoBackupDesc')}
              onClick={() => void openBackupDialog()}
            >
              {t('settings.autoBackupManage')}
            </button>
          </div>
        </SettingsRow>
        {/* 卡片中部是一个三列网格（标签 / 控件 / 读数），周期、用量、配额三行共用：
            用量条与配额滑块同住控件列，所以等长且左右对齐；读数列的宽度取两行
            读数里较宽的一条，两行读数的右缘因此对齐。 */}
        <div className="backup-grid">
          <span className="backup-interval-label">{t('settings.autoBackupInterval')}</span>
          <div
            className="backup-interval-chips"
            role="group"
            aria-label={t('settings.autoBackupInterval')}
          >
            {INTERVAL_CHOICES.map((hours) => (
              <button
                key={hours}
                type="button"
                className={`backup-interval-chip ${backupInterval === hours ? 'is-active' : ''}`}
                aria-pressed={backupInterval === hours}
                aria-label={`${t('settings.autoBackupInterval')}: ${intervalLabelFor(hours)}`}
                title={intervalLabelFor(hours)}
                disabled={intervalBusy}
                onClick={() => void handleBackupIntervalChange(hours)}
              >
                {intervalShortLabelFor(hours)}
              </button>
            ))}
          </div>
          <div className={`backup-space is-${quotaState}`} data-backup-usage-state={quotaState}>
            <span className="backup-space-title">{t('settings.backupSpace')}</span>
            <div
              className="backup-space-track"
              role={quotaBytes > 0 ? 'meter' : undefined}
              aria-label={quotaBytes > 0 ? t('settings.backupSpace') : undefined}
              aria-valuemin={quotaBytes > 0 ? 0 : undefined}
              aria-valuemax={quotaBytes > 0 ? quotaBytes : undefined}
              aria-valuenow={quotaBytes > 0 ? autoBackupUsage : undefined}
            >
              <span
                className="backup-space-used"
                style={{ transform: `scaleX(${quotaFill / 100})` }}
              />
            </div>
            {/* 读数一行说尽；完整的状态说明进 title（悬停才看，不占读数列宽度）。 */}
            <span className="backup-space-amount" title={quotaUsageTitle}>
              {quotaUsageText}
            </span>
          </div>
          {/* 配额行：标签 + 滑块 + 读数。读数列里「∞ 无限制」开关在前、数值在后，
              整体右对齐——数值的右缘与上一行的用量读数对齐。数值走占宽槽（恒按
              最宽的 200 GB 占位），切到无限制时留空，开关不横移。 */}
          <div className="backup-quota-row">
            <label className="backup-quota-label" htmlFor="backup-quota-slider">
              {t('settings.backupQuota')}
            </label>
            <input
              id="backup-quota-slider"
              className="backup-quota-slider"
              type="range"
              min={QUOTA_MIN_GB}
              max={QUOTA_MAX_GB}
              step={1}
              value={quotaGB}
              style={quotaSliderStyle}
              disabled={quotaBytes === 0}
              aria-label={t('settings.backupQuota')}
              aria-valuetext={
                quotaBytes === 0 ? t('settings.backupUnlimited') : `${quotaGB} GB`
              }
              title={t('settings.backupQuotaHint')}
              onChange={(event) => setQuotaBytes(Number(event.target.value) * GIB)}
              onPointerUp={commitQuotaInput}
              onKeyUp={commitQuotaInput}
              onBlur={commitQuotaInput}
            />
            <span className="backup-quota-readout">
              <button
                type="button"
                className={`backup-quota-unlimited${quotaBytes === 0 ? ' is-active' : ''}`}
                aria-pressed={quotaBytes === 0}
                onClick={toggleQuotaUnlimited}
              >
                <InfinityIcon size={12} aria-hidden="true" />
                {t('settings.backupUnlimited')}
              </button>
              <span className="backup-quota-value">
                <StackedText reserve={[`${QUOTA_MAX_GB} GB`]}>
                  {quotaBytes === 0 ? '' : `${quotaGB} GB`}
                </StackedText>
              </span>
            </span>
          </div>
        </div>
        {/* 卡底：手动备份与恢复。「导出备份」存到用户指定的位置（和上面的
            「立即备份」存进自动备份目录相区分）；「导入备份」只新增、不覆盖。 */}
        <SettingsRow
          className="backup-manual-row"
          titleId="data-manual-backup-title"
          title={t('settings.manualBackupTitle')}
          desc={t('settings.manualBackupDesc')}
        >
          <div className="settings-row-actions">
            <button
              className={`backup-btn backup-btn--small backup-btn--primary ${
                busyAction === 'export' ? 'is-busy' : ''
              }`}
              onClick={() => void handleExport()}
              disabled={backupBusy}
              aria-busy={busyAction === 'export'}
              aria-label={
                busyAction === 'export' ? t('settings.dataBusyExporting') : t('settings.export')
              }
            >
              <StackedText reserve={[t('settings.export'), t('settings.dataBusyExporting')]}>
                {busyAction === 'export' ? t('settings.dataBusyExporting') : t('settings.export')}
              </StackedText>
            </button>
            <button
              className={`backup-btn backup-btn--small ${busyAction === 'import' ? 'is-busy' : ''}`}
              onClick={() => void handleImport()}
              disabled={backupBusy}
              aria-busy={busyAction === 'import'}
              aria-label={
                busyAction === 'import' ? t('settings.dataBusyImporting') : t('settings.import')
              }
            >
              <StackedText reserve={[t('settings.import'), t('settings.dataBusyImporting')]}>
                {busyAction === 'import' ? t('settings.dataBusyImporting') : t('settings.import')}
              </StackedText>
            </button>
          </div>
        </SettingsRow>
        {feedbackSlot(['backup', 'autobackup'])}
      </section>

      {/* 导出为其他格式：CSV / ICS 不是备份、也导不回来，所以单独成卡，不和
          备份放在一起（格式细节见按钮 title）。 */}
      <section className="settings-card" aria-labelledby="data-export-title">
        <SettingsRow
          titleId="data-export-title"
          title={t('settings.dataExportGroup')}
          desc={t('settings.dataExportDesc')}
        >
          <div className="settings-row-actions">
            <button
              className={`backup-btn backup-btn--small ${busyAction === 'csv' ? 'is-busy' : ''}`}
              onClick={() => void handleExportCsv()}
              disabled={backupBusy}
              aria-busy={busyAction === 'csv'}
              title={t('settings.csvExportTitle')}
              aria-label={
                busyAction === 'csv' ? t('settings.dataBusyCsv') : t('settings.csvExport')
              }
            >
              <StackedText reserve={[t('settings.csvExport'), t('settings.dataBusyCsv')]}>
                {busyAction === 'csv' ? t('settings.dataBusyCsv') : t('settings.csvExport')}
              </StackedText>
            </button>
            <button
              className={`backup-btn backup-btn--small ${busyAction === 'ics' ? 'is-busy' : ''}`}
              onClick={() => void handleExportIcs()}
              disabled={backupBusy}
              aria-busy={busyAction === 'ics'}
              title={t('settings.icsExportTitle')}
              aria-label={
                busyAction === 'ics' ? t('settings.dataBusyIcs') : t('settings.icsExport')
              }
            >
              <StackedText reserve={[t('settings.icsExport'), t('settings.dataBusyIcs')]}>
                {busyAction === 'ics' ? t('settings.dataBusyIcs') : t('settings.icsExport')}
              </StackedText>
            </button>
          </div>
        </SettingsRow>
        {feedbackSlot(['csv', 'ics'])}
      </section>

      {/* 数据存放位置：正文常驻隐私/用途说明；打开目录、恢复默认、更改同排，
          复制贴在路径旁边。 */}
      <section className="settings-card" aria-labelledby="data-location-title">
        <div className="settings-dataloc">
          <div className="settings-row">
            <div className="settings-dataloc-main">
              <span className="settings-dataloc-head">
                <span className="settings-dataloc-title" id="data-location-title">
                  {t('settings.dataLocation')}
                </span>
                <span className="settings-dataloc-tag">{dataLocTag}</span>
              </span>
              {/* 路径与「复制」同一行：复制的就是这串路径，按钮贴在它右边才好认；
                  右上角的动作组只留文字按钮。 */}
              <span className="settings-dataloc-pathline">
                <span
                  className={`settings-dataloc-path ${
                    dataLoc.error && !dataLoc.pendingRestart ? 'is-error' : ''
                  }`}
                  role={dataLoc.error && !dataLoc.pendingRestart ? 'alert' : undefined}
                  title={dataLocDesc}
                >
                  {dataLocDesc}
                </span>
                <button
                  className="backup-btn backup-btn--small settings-dataloc-copy"
                  aria-label={
                    pathCopied ? t('settings.dataLocationCopied') : t('settings.dataLocationCopy')
                  }
                  title={
                    pathCopied ? t('settings.dataLocationCopied') : t('settings.dataLocationCopy')
                  }
                  disabled={!dataLoc.path}
                  onClick={() => void copyDataPath()}
                >
                  {pathCopied ? (
                    <Check size={12} aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )}
                </button>
              </span>
              <span className="settings-dataloc-privacy">{t('settings.dataLocationPrivacy')}</span>
            </div>
            <div className="settings-row-actions">
              <button
                className="backup-btn backup-btn--small settings-row-btn-sm"
                title={t('settings.openDataDir')}
                onClick={() => void handleOpenDataDir()}
              >
                {t('settings.dataLocationOpen')}
              </button>
              {/* 「恢复默认」常驻渲染：非自定义位置时禁用。条件渲染会让整组
                  按钮在默认/自定义切换时横向跳一格。 */}
              <button
                className="backup-btn backup-btn--small settings-row-btn-sm"
                disabled={dataLocBusy || dataLoc.pendingRestart || !dataLoc.isCustom}
                onClick={() => setDataLocConfirm('reset')}
              >
                {t('settings.dataLocationReset')}
              </button>
              <button
                className="backup-btn backup-btn--small settings-row-btn-sm"
                disabled={dataLocBusy || dataLoc.pendingRestart}
                title={t('settings.dataLocationChangeTitle')}
                onClick={() => void chooseDataLocation()}
              >
                {t('settings.dataLocationChange')}
              </button>
            </div>
          </div>
          <span className="sr-only" role="status">
            {pathCopied ? t('settings.dataLocationCopied') : ''}
          </span>
        </div>
        {feedbackSlot(['dataloc'])}
      </section>

      {/* 自动备份管理对话框：列表/导入/另存为/删除；周期 chips 已提到卡面。 */}
      <AnimatePresence>
        {backupDialogOpen && (
          <BackupListDialog
            items={autoBackups}
            loadError={autoBackupError}
            busy={backupBusy}
            status={dialogStatus}
            error={dialogError}
            progress={busyAction === 'dialog-import' || busyAction === 'dialog-cleanup' ? progressText(['autobackup']) : null}
            summaries={backupSummaries}
            quotaBytes={quotaBytes}
            onImport={(name) =>
              setPendingImport({ kind: 'auto', name, summary: backupSummaries[name] ?? null })
            }
            onCleanup={() => void handleAutoBackupCleanup()}
            onSaveAs={(name) => void handleAutoBackupSaveAs(name)}
            onDelete={(name) => void handleAutoBackupDelete(name)}
            onClose={() => {
              setBackupDialogOpen(false)
              setDialogStatus(null)
              setDialogError(null)
            }}
          />
        )}
      </AnimatePresence>

      {/* 导入前的确认：写明这份备份里有多少任务和附件；带应用设置时可勾选一并恢复。
          文件导入与备份列表导入共用。 */}
      <AnimatePresence>
        {pendingImport && (
          <ConfirmDialog
            message={
              pendingImport.summary
                ? t('settings.importConfirmMessage', {
                    tasks: pendingImport.summary.taskCount,
                    projects: pendingImport.summary.projectCount,
                    attachments: pendingImport.summary.attachmentCount
                  })
                : t('settings.importConfirmGeneric')
            }
            confirmLabel={t('settings.import')}
            danger={false}
            onConfirm={() => void runPendingImport()}
            onClose={() => setPendingImport(null)}
          >
            {pendingImport.summary?.hasSettings && (
              <label className="confirm-option">
                <input
                  type="checkbox"
                  checked={includeSettings}
                  onChange={(event) => setIncludeSettings(event.target.checked)}
                />
                {t('settings.importConfirmIncludeSettings')}
              </label>
            )}
          </ConfirmDialog>
        )}
      </AnimatePresence>

      {/* 数据存放位置的知情确认：复制（新目录）/ 采用（重装恢复）/ 恢复默认。
          确认即迁移并自动重启；取消清空主进程 offer，不落任何盘。 */}
      <AnimatePresence>
        {dataLocConfirm === 'copy' && dataLoc.offered && (
          <ConfirmDialog
            message={t('settings.dataLocationConfirmCopy', { path: dataLoc.offered })}
            confirmLabel={t('settings.dataLocationConfirmCopyLabel')}
            onConfirm={() => void confirmDataLocation()}
            onClose={cancelDataLocation}
          />
        )}
        {dataLocConfirm === 'adopt' && dataLoc.offered && (
          <ConfirmDialog
            message={t('settings.dataLocationConfirmAdopt')}
            confirmLabel={t('settings.dataLocationConfirmAdoptLabel')}
            onConfirm={() => void confirmDataLocation()}
            onClose={cancelDataLocation}
          />
        )}
        {dataLocConfirm === 'reset' && (
          <ConfirmDialog
            message={t('settings.dataLocationResetConfirm')}
            confirmLabel={t('settings.dataLocationReset')}
            onConfirm={() => void confirmResetDataLocation()}
            onClose={() => setDataLocConfirm(null)}
          />
        )}
      </AnimatePresence>
    </>
  )
}