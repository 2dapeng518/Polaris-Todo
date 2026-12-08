import { useState } from 'react'
import type { UpdateState } from '@shared/types'
import { useUpdateStore } from '../../stores/useUpdateStore'
import { useAppVersion } from '../../stores/useAppVersion'
import { useT, type Translate } from '../../stores/useLocaleStore'
import { PolarisMark } from '../PolarisMark'
import { RefreshCw } from '../Icon'
import { STACK_ITEMS, StackGlyph } from './techStack'

/** 更新状态一行说清；错误细节另有 settings-error，这里不堆长文。 */
function updateStatusText(state: UpdateState | null, t: Translate): string {
  if (!state) return t('settings.update.idle')
  switch (state.status) {
    case 'unsupported':
      return t('settings.update.unsupported')
    case 'checking':
      return t('settings.update.checking')
    case 'available':
      return t('settings.update.available', { version: state.latestVersion ?? '' })
    case 'downloading':
      return t('settings.update.downloading', {
        version: state.latestVersion ?? '',
        percent: state.percent ?? 0
      })
    case 'downloaded':
      return t('settings.update.downloaded', { version: state.latestVersion ?? '' })
    case 'up-to-date':
      return t('settings.update.upToDate')
    case 'error':
      return t('settings.update.error')
    default:
      return t('settings.update.idle')
  }
}

// 设置窗口的「关于」页（设置窗口化之前是页脚开关拉起的模态对话框）：品牌与
// 版本、检查更新、技术栈、许可与致谢、打开声明目录。纯只读 + 两个动作；
// 「检查更新」与更新弹窗的逻辑和设置还是浮层时一致（手动检查永远给答案；
// 发现/下载/就绪由 UpdateDialog 展示，它挂在 SettingsWindow 上）。
export function AboutSection() {
  const t = useT()
  // 进页面才取；与主界面页脚共用同一份版本号缓存，失败下次进页面重试。
  const version = useAppVersion()
  const update = useUpdateStore((state) => state.state)
  const checkUpdate = useUpdateStore((state) => state.check)
  const openUpdateDialog = useUpdateStore((state) => state.openDialog)
  const [updateChecking, setUpdateChecking] = useState(false)
  // 手动点过检查才展示状态文案：dev 的 unsupported 默认不落字（占位槽仍在）。
  const [updateAsked, setUpdateAsked] = useState(false)
  const [noticesError, setNoticesError] = useState<string | null>(null)

  // 状态行常驻占位一行，高度永远不变：检查结果落进这一行，不撑高卡片，下面
  // 的内容也就不会跳动。还没有结论时给一句中性的引导（dev 与安装包里都说得通）。
  const updateErrorDetail = update?.status === 'error' && update.error ? update.error : null
  const updateStatusVisible =
    !!update &&
    (updateAsked ||
      ['checking', 'available', 'downloading', 'downloaded', 'up-to-date', 'error'].includes(update.status))
  const updateStatusResolved = updateErrorDetail ?? (updateStatusVisible && update ? updateStatusText(update, t) : '')
  const updateStatusValue = updateStatusResolved || t('settings.update.idleHint')

  const handleCheckUpdate = async () => {
    setUpdateChecking(true)
    setUpdateAsked(true)
    try {
      // 手动检查忽略「跳过此版本」；发现新版时 store 会顺手拉起更新弹窗。
      await checkUpdate()
    } catch {
      // 主进程会把 error 快照推回来，这里不另造一份错误文案。
    } finally {
      setUpdateChecking(false)
    }
  }

  const openNoticesDir = async () => {
    setNoticesError(null)
    try {
      const result = await window.polaris.app.openNoticesDir()
      if (!result.opened && result.error) {
        setNoticesError(t('settings.openNoticesFailed', { error: result.error }))
      }
    } catch (error) {
      setNoticesError(t('settings.openNoticesFailed', { error: String(error) }))
    }
  }

  return (
    <>
      {/* 品牌卡：星标、名字与一句话定位居中排布，是这一页的视觉落点；版本与
          许可压在下方。版本取不到就只显示品牌名。 */}
      <section className="settings-card about-brand-card" aria-labelledby="about-brand-name">
        <div className="about-brand">
          <PolarisMark size={56} />
          <div className="about-brand-line">
            <span className="about-brand-name" id="about-brand-name">
              Polaris
            </span>
            {version && <span className="about-brand-version">{version}</span>}
          </div>
          <p className="about-brand-tagline">{t('settings.aboutTagline')}</p>
          <p className="about-brand-desc">{t('settings.aboutTaglineDetail')}</p>
          <div className="about-brand-license">{t('settings.licenseLine')}</div>
        </div>
      </section>

      {/* 更新：检查入口 + 常驻的状态行。已下载时按钮换成「查看更新」重开弹窗。
          这一行不走通用的 SettingsRow：按钮要对齐标题那一行，而不是「标题 +
          状态」两行的整体中线。状态行永远渲染，点击检查前后高度不变。 */}
      <section className="settings-card" aria-labelledby="about-update-title">
        <div className="settings-row about-update-row">
          <div className="settings-row-title" id="about-update-title">
            {t('settings.updateGroup')}
          </div>
          <div className="settings-row-desc">
            <span
              className={`settings-update-status${updateErrorDetail ? ' is-error' : ''}`}
              title={updateErrorDetail ?? undefined}
            >
              {updateStatusValue}
            </span>
          </div>
          <div className="about-update-action">
            {update?.status === 'downloaded' ? (
              <button className="update-action ready" onClick={openUpdateDialog}>
                <RefreshCw size={13} aria-hidden="true" />
                {t('settings.viewUpdate')}
              </button>
            ) : (
              <button
                className="update-action"
                onClick={() => void handleCheckUpdate()}
                disabled={
                  updateChecking ||
                  update?.status === 'checking' ||
                  update?.status === 'downloading'
                }
              >
                <RefreshCw size={13} aria-hidden="true" />
                {t('settings.checkUpdate')}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 技术栈与第三方声明：同一张定义表，名目列对齐。技术栈是一排单色品牌
          标识胶囊（只作说明、不可点）；字体、图标等全部第三方组件的许可声明
          随安装包走（resources/NOTICE + licenses/，OFL / MIT 只要求声明随分发
          附上），这里只留一行指路和打开入口，不再逐项罗列。 */}
      <section className="settings-card">
        <div className="settings-card-head">
          <div className="settings-card-label">{t('settings.creditsTitle')}</div>
          <button className="backup-btn backup-btn--small" onClick={() => void openNoticesDir()}>
            {t('settings.aboutOpenNotices')}
          </button>
        </div>
        <div className="about-credits">
          <div className="about-credit-row is-stack">
            <span className="about-credit-label">{t('settings.stackTitle')}</span>
            <ul className="about-stack">
              {STACK_ITEMS.map((item) => (
                <li key={item.name} className="about-stack-item">
                  <StackGlyph path={item.path} />
                  {item.name}
                </li>
              ))}
            </ul>
          </div>
          <div className="about-credit-row is-note">
            <span className="about-credit-label">{t('settings.notices')}</span>
            <span className="about-credit-value">
              {t('settings.creditsNote')}
              {/* 声明路径同样语言中立，mono 呈现。 */}
              <span className="about-credit-paths">resources/NOTICE · resources/licenses/</span>
            </span>
          </div>
        </div>
        {noticesError && (
          <div className="settings-error" role="alert">{noticesError}</div>
        )}
      </section>
    </>
  )
}
