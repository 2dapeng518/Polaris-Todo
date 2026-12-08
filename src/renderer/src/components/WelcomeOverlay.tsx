import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { useFocusTrap } from '../lib/useFocusTrap'
import { useOverlayClose } from '../lib/useOverlayClose'
import { useT } from '../stores/useLocaleStore'
import { PolarisMark } from './PolarisMark'
import { ThemePicker } from './ThemePicker'

// 首次安装欢迎页：只在新建库第一次启动时出现。主窗口已经就绪，这层浮层
// 盖在上面；选主题即时生效，开始/跳过都写 onboarding_done，之后不再出现。
// 示例任务沿用现有首启种子，不在这里做选择，只告知可随时删除。
export function WelcomeOverlay() {
  const t = useT()
  const [state, setState] = useState<'loading' | 'show' | 'done'>('loading')
  const panelRef = useRef<HTMLDivElement>(null)
  const startRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let cancelled = false
    window.polaris.app
      .getOnboarding()
      .then((done) => {
        if (!cancelled) setState(done ? 'done' : 'show')
      })
      .catch(() => {
        // 读取失败不阻塞进入：欢迎页不是功能前置条件。
        if (!cancelled) setState('done')
      })
    return () => {
      cancelled = true
    }
  }, [])

  // 开始与跳过都写同一笔完成标记；IPC 失败也照常进入，不把用户困在欢迎页。
  const finish = async () => {
    try {
      await window.polaris.app.completeOnboarding()
    } catch {
      // ignore
    }
    setState('done')
  }

  // 「从备份恢复」：先按完成欢迎页处理（收起浮层），再直接打开设置的
  // 「数据与备份」页——那里有「导入备份」。打开失败也不把用户留在浮层里。
  const restoreFromBackup = async () => {
    await finish()
    try {
      await window.polaris.app.openSettings('data')
    } catch {
      // ignore
    }
  }

  useFocusTrap(panelRef, state === 'show', startRef)
  useOverlayClose(state === 'show', () => void finish())

  if (state === 'loading') return <div className="welcome-boot" aria-hidden="true" />
  if (state === 'done') return null

  return (
    <motion.div
      className="welcome-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
    >
      <motion.div
        ref={panelRef}
        className="welcome-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        tabIndex={-1}
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 380, damping: 34 }}
      >
        <div className="welcome-brand">
          <PolarisMark size={30} />
          <span>Polaris</span>
        </div>
        <h1 className="welcome-title" id="welcome-title">
          {t('welcome.title')}
        </h1>
        <p className="welcome-lede">{t('welcome.lede')}</p>
        <p className="welcome-samples-note">{t('welcome.samplesNote')}</p>
        <div className="welcome-theme-label" id="welcome-theme-label">
          {t('welcome.theme')}
        </div>
        <ThemePicker className="welcome-theme-grid" labelledBy="welcome-theme-label" />
        <p className="welcome-theme-hint">{t('welcome.themeHint')}</p>
        <div className="welcome-actions">
          <button type="button" className="welcome-skip" onClick={() => void finish()}>
            {t('welcome.skip')}
          </button>
          <button ref={startRef} type="button" className="welcome-start" onClick={() => void finish()}>
            {t('welcome.start')}
          </button>
        </div>
        {/* 换电脑 / 重装后的恢复入口：按钮组下方一行安静的文字链接，不抢
            「开始使用」的戏；点它同样算完成欢迎页。 */}
        <button type="button" className="welcome-restore" onClick={() => void restoreFromBackup()}>
          {t('welcome.restore')}
        </button>
      </motion.div>
    </motion.div>
  )
}