import { useEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import type { AutoBackupItem, DataLocationState } from '@shared/types'
import { Check, Copy, HardDrive } from '../Icon'
import { ConfirmDialog } from '../ConfirmDialog'
import { BackupListDialog, formatBackupSize } from '../BackupListDialog'
import { useLocale, useT } from '../../stores/useLocaleStore'
import { formatCompletedAt } from '../../lib/dates'
import { SettingsRow } from './SettingsRow'

// 反馈按动作归到对应的卡：状态行贴着触发它的按钮，而不是整页共用一条。
type BackupAction = 'backup' | 'csv' | 'ics' | 'autobackup' | 'samples' | 'dataloc'
type BusyAction =
  | 'export'
  | 'import'
  | 'csv'
  | 'ics'
  | 'samples'
  | 'dialog-import'
  | 'dialog-save'
  | 'dialog-delete'

const INTERVAL_CHOICES = [0, 12, 24, 72, 168] as const
const GIB = 1024 ** 3
const QUOTA_DEFAULT_GB = 30
const QUOTA_MIN_GB = 1
const QUOTA_MAX_GB = 200

// 「数据与备份」：备份/恢复（JSON）、导出（CSV/ICS）、自动备份、数据存放位置，
// 四个任务模块各一张卡；示例数据降为底部低强调行，载入前必须确认。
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
  const [samplesConfirm, setSamplesConfirm] = useState(false)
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
    resetFeedback()
  }

  const finishAction = () => {
    setBackupBusy(false)
    setBusyAction(null)
  }

  // 模态动作：busy 门与动作归属照旧，但状态只落对话框自己的槽，不动页面卡。
  const beginDialogAction = (busy: BusyAction) => {
    setBackupAction('autobackup')
    setBusyAction(busy)
    setBackupBusy(true)
    setDialogStatus(null)
    setDialogError(null)
  }

  const loadAutoBackups = async () => {
    setAutoBackupError(null)
    try {
      const result = await window.polaris.backups.list()
      if (result.ok && result.items) setAutoBackups(result.items)
      else setAutoBackupError(t('settings.autoBackupLoadFailed', { error: result.error ?? '' }))
    } catch (error) {
      setAutoBackupError(t('settings.autoBackupLoadFailed', { error: String(error) }))
    }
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

    return () => {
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

  const handleImport = async () => {
    beginAction('backup', 'import')
    try {
      const result = await window.polaris.data.import()
      if (result.ok) {
        setBackupStatus(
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
        )
      } else if (!result.canceled && result.error) {
        setBackupError(t('settings.importFailed', { error: result.error }))
      }
    } catch (error) {
      setBackupError(t('settings.importFailed', { error: String(error) }))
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

  // 载入示例会往真实数据里写任务/项目，还可能带一条明日提醒：先确认再落库。
  const requestLoadSamples = () => {
    setBackupAction('samples')
    resetFeedback()
    setSamplesConfirm(true)
  }

  const handleLoadSamples = async () => {
    beginAction('samples', 'samples')
    try {
      const result = await window.polaris.data.loadSamples()
      setBackupStatus(
        t('settings.samplesLoaded', {
          count: result.tasksAdded,
          projects: result.projectsCreated,
          skipped: result.tasksSkipped
        })
      )
    } catch (error) {
      setBackupError(t('settings.samplesLoadFailed', { error: String(error) }))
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
    await loadAutoBackups()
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

  // 与 handleImport 完全同语义：合并非破坏，计数进对话框状态槽。
  const handleAutoBackupImport = async (name: string) => {
    beginDialogAction('dialog-import')
    try {
      const result = await window.polaris.backups.import(name)
      if (result.ok) {
        setDialogStatus(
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
        )
      } else if (result.error) {
        setDialogError(t('settings.importFailed', { error: result.error }))
      }
    } catch (error) {
      setDialogError(t('settings.importFailed', { error: String(error) }))
    } finally {
      finishAction()
    }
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
  const autoBackupTitle = t('settings.autoBackup')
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
              interval: intervalLabel,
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

  // 页面反馈按动作归属；模态自己的状态走 dialogStatus/dialogError，页面这条
// 留在原地不消失，开/关模态不会让页面高度跳一下。
  const feedbackFor = (action: BackupAction) => {
    if (backupAction !== action) return null
    return (
      <>
        {backupStatus && (
          <div
            className="settings-hint backup-feedback"
            data-backup-feedback={action}
            role="status"
          >
            {backupStatus}
          </div>
        )}
        {backupError && (
          <div
            className="settings-error backup-feedback"
            data-backup-feedback={action}
            role="alert"
          >
            {backupError}
          </div>
        )}
      </>
    )
  }

  return (
    <>
      {/* 完整备份（ZIP，含附件） */}
      <section className="settings-card" aria-labelledby="data-backup-title">
        <SettingsRow
          titleId="data-backup-title"
          title={t('settings.dataBackupGroup')}
          desc={t('settings.backupDesc')}
        >
          <div className="settings-row-actions">
            <button
              className={`backup-btn backup-btn--small backup-btn--primary ${
                busyAction === 'export' ? 'is-busy' : ''
              }`}
              onClick={() => void handleExport()}
              disabled={backupBusy}
              aria-busy={busyAction === 'export'}
            >
              {busyAction === 'export' ? t('settings.dataBusyExporting') : t('settings.export')}
            </button>
            <button
              className={`backup-btn backup-btn--small ${busyAction === 'import' ? 'is-busy' : ''}`}
              onClick={() => void handleImport()}
              disabled={backupBusy}
              aria-busy={busyAction === 'import'}
            >
              {busyAction === 'import' ? t('settings.dataBusyImporting') : t('settings.import')}
            </button>
          </div>
        </SettingsRow>
        {feedbackFor('backup')}
      </section>

      {/* 导出为其他格式：CSV / ICS 各一行，说明常驻可见。 */}
      <section className="settings-card" aria-labelledby="data-export-title">
        <div className="settings-card-head">
          <div className="settings-row-title" id="data-export-title">
            {t('settings.dataExportGroup')}
          </div>
        </div>
        <SettingsRow title={t('settings.csvExportFormat')} desc={t('settings.csvExportDesc')}>
          <button
            className={`backup-btn backup-btn--small ${busyAction === 'csv' ? 'is-busy' : ''}`}
            onClick={() => void handleExportCsv()}
            disabled={backupBusy}
            aria-busy={busyAction === 'csv'}
            title={t('settings.csvExportTitle')}
          >
            {busyAction === 'csv' ? t('settings.dataBusyCsv') : t('settings.csvExport')}
          </button>
        </SettingsRow>
        <SettingsRow title={t('settings.icsExportFormat')} desc={t('settings.icsExportDesc')}>
          <button
            className={`backup-btn backup-btn--small ${busyAction === 'ics' ? 'is-busy' : ''}`}
            onClick={() => void handleExportIcs()}
            disabled={backupBusy}
            aria-busy={busyAction === 'ics'}
            title={t('settings.icsExportTitle')}
          >
            {busyAction === 'ics' ? t('settings.dataBusyIcs') : t('settings.icsExport')}
          </button>
        </SettingsRow>
        {feedbackFor('csv')}
        {feedbackFor('ics')}
      </section>

      {/* 自动备份：状态 + 列表入口 + 内联周期 chips；保留上限只在模态里说。 */}
      <section className="settings-card" aria-labelledby="data-auto-backup-title">
        <SettingsRow
          titleId="data-auto-backup-title"
          title={autoBackupTitle}
          desc={autoBackupError ?? autoBackupMeta}
          alert={Boolean(autoBackupError)}
        >
          <button
            className="backup-btn backup-btn--small auto-backup-manage"
            aria-haspopup="dialog"
            title={t('settings.autoBackupDesc')}
            onClick={() => void openBackupDialog()}
          >
            {t('settings.autoBackupManage')}
          </button>
        </SettingsRow>
        <div className="backup-interval-row">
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
        </div>
        <div className={`backup-space is-${quotaState}`} data-backup-usage-state={quotaState}>
          <div className="backup-space-head">
            <span className="backup-space-title">
              <HardDrive size={14} aria-hidden="true" />
              {t('settings.backupSpace')}
            </span>
            <span className="backup-space-amount">
              {quotaBytes === 0
                ? t('settings.backupSpaceUnlimited', {
                    used: formatBackupSize(autoBackupUsage)
                  })
                : t('settings.backupSpaceUsed', {
                    used: formatBackupSize(autoBackupUsage),
                    quota: formatBackupSize(quotaBytes)
                  })}
            </span>
          </div>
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
          {quotaState !== 'ok' && (
            <div className="backup-space-foot">
              <span className="backup-space-status">
                {quotaBytes === 0
                  ? t('settings.backupSpaceNoLimit')
                  : quotaState === 'limit'
                    ? t('settings.backupSpaceOver', { percent: quotaPercent })
                    : t('settings.backupSpacePercent', { percent: quotaPercent })}
              </span>
              {quotaState === 'warning' && (
                <span className="backup-space-warning">{t('settings.backupSpaceWarning')}</span>
              )}
              {quotaState === 'limit' && (
                <span className="backup-space-warning">{t('settings.backupSpacePaused')}</span>
              )}
            </div>
          )}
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
            <span className="backup-quota-value">
              {quotaBytes === 0 ? t('settings.backupUnlimited') : `${quotaGB} GB`}
            </span>
            <button
              type="button"
              className={`backup-quota-unlimited${quotaBytes === 0 ? ' is-active' : ''}`}
              aria-pressed={quotaBytes === 0}
              onClick={toggleQuotaUnlimited}
            >
              {t('settings.backupUnlimited')}
            </button>
          </div>
        </div>
        {feedbackFor('autobackup')}
      </section>

      {/* 数据存放位置：正文常驻隐私/用途说明；打开目录、复制、更改同排。 */}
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
              <span
                className={`settings-dataloc-path ${dataLoc.error && !dataLoc.pendingRestart ? 'is-error' : ''}`}
                role={dataLoc.error && !dataLoc.pendingRestart ? 'alert' : undefined}
                title={dataLocDesc}
              >
                {dataLocDesc}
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
              <button
                className="backup-btn backup-btn--small settings-row-btn-sm settings-dataloc-copy"
                aria-label={pathCopied ? t('settings.dataLocationCopied') : t('settings.dataLocationCopy')}
                title={pathCopied ? t('settings.dataLocationCopied') : t('settings.dataLocationCopy')}
                disabled={!dataLoc.path}
                onClick={() => void copyDataPath()}
              >
                {pathCopied ? (
                  <Check size={12} aria-hidden="true" />
                ) : (
                  <Copy size={12} aria-hidden="true" />
                )}
              </button>
              {dataLoc.isCustom && (
                <button
                  className="backup-btn backup-btn--small settings-row-btn-sm"
                  disabled={dataLocBusy || dataLoc.pendingRestart}
                  onClick={() => setDataLocConfirm('reset')}
                >
                  {t('settings.dataLocationReset')}
                </button>
              )}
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
        {feedbackFor('dataloc')}
      </section>

      {/* 示例数据：onboarding 素材，低强调放最后；点击先确认写入后果。 */}
      <section className="settings-card" aria-labelledby="data-samples-title">
        <SettingsRow
          titleId="data-samples-title"
          title={t('settings.samplesGroup')}
          desc={t('settings.samplesDesc')}
        >
          <button
            className="backup-btn backup-btn--small"
            onClick={requestLoadSamples}
            title={t('settings.samplesLoadTitle')}
          >
            {t('settings.samplesLoad')}
          </button>
        </SettingsRow>
        {feedbackFor('samples')}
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
            onImport={(name) => void handleAutoBackupImport(name)}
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
        {samplesConfirm && (
          <ConfirmDialog
            message={t('settings.samplesConfirm')}
            confirmLabel={t('settings.samplesLoad')}
            onConfirm={() => {
              setSamplesConfirm(false)
              void handleLoadSamples()
            }}
            onClose={() => {
              setSamplesConfirm(false)
              setBackupAction(null)
            }}
          />
        )}
      </AnimatePresence>
    </>
  )
}