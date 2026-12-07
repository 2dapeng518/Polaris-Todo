import { useEffect, useState } from 'react'
import type { AutoStartState, WidgetState } from '@shared/types'
import type { MessageKey } from '@shared/i18n'
import { WIDGET_SIZE_ORDER, type WidgetSize } from '@shared/widgetSettings'
import { useT } from '../../stores/useLocaleStore'
import { SettingsRow, Switch } from './SettingsRow'

const WIDGET_SIZE_LABEL: Record<WidgetSize, MessageKey> = {
  compact: 'settings.widgetSizeCompact',
  standard: 'settings.widgetSizeStandard',
  spacious: 'settings.widgetSizeSpacious'
}

// 「常规」：开机自启 / 关窗驻托盘 / 桌面小组件。全局快速添加的开关与自定义
// 已抽到独立的「快捷键」分类页（HotkeySection），这里不再承载热键。
export function GeneralSection() {
  const t = useT()
  const [autoStart, setAutoStart] = useState<AutoStartState>({
    enabled: false,
    supported: true
  })
  const [busy, setBusy] = useState(false)
  const [closeToTray, setCloseToTray] = useState(true)
  const [widget, setWidget] = useState<WidgetState>({
    enabled: false,
    visible: false,
    attached: false,
    fallback: false,
    size: 'standard'
  })

  // 进入本页时取一次当前值（廉价 IPC）；离开页面即作废迟到的回执。
  useEffect(() => {
    let cancelled = false

    window.polaris.app
      .getAutoStart()
      .then((state) => {
        if (!cancelled) setAutoStart(state)
      })
      .catch((error) => {
        if (!cancelled) {
          setAutoStart({ enabled: false, supported: false, error: String(error) })
        }
      })

    window.polaris.app
      .getCloseToTray()
      .then((value) => {
        if (!cancelled) setCloseToTray(value)
      })
      .catch(() => {
        if (!cancelled) setCloseToTray(true)
      })

    window.polaris.widget
      .getState()
      .then((state) => {
        if (!cancelled) setWidget(state)
      })
      .catch(() => {
        // 状态读不到就保持关闭态；开关点击会再走一次真实 IPC。
      })

    return () => {
      cancelled = true
    }
  }, [])

  // 贴片是异步的（等首帧 + SetParent）：开关先落下，状态行在窗口真正
  // 可见/降级后自己更新，不假装已经贴好。
  useEffect(() => {
    if (!widget.enabled || widget.visible) return
    let cancelled = false
    const timer = window.setInterval(() => {
      window.polaris.widget
        .getState()
        .then((state) => {
          if (!cancelled) setWidget(state)
          if (state.visible || !state.enabled) window.clearInterval(timer)
        })
        .catch(() => {
          window.clearInterval(timer)
        })
    }, 500)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [widget.enabled, widget.visible])

  const toggleAutoStart = async () => {
    if (busy || !autoStart.supported) return
    setBusy(true)

    try {
      const next = await window.polaris.app.setAutoStart(!autoStart.enabled)
      setAutoStart(next)
    } catch (error) {
      setAutoStart((current) => ({ ...current, error: String(error) }))
    } finally {
      setBusy(false)
    }
  }

  const toggleCloseToTray = async () => {
    const next = !closeToTray
    setCloseToTray(next)
    try {
      await window.polaris.app.setCloseToTray(next)
    } catch {
      setCloseToTray(!next)
    }
  }

  const toggleWidget = async () => {
    const next = !widget.enabled
    setWidget((current) => ({ ...current, enabled: next }))
    try {
      const state = await window.polaris.widget.setEnabled(next)
      setWidget(state)
    } catch {
      setWidget((current) => ({ ...current, enabled: !next }))
    }
  }

  const changeWidgetSize = async (size: WidgetSize) => {
    const previous = widget.size
    setWidget((current) => ({ ...current, size }))
    try {
      const state = await window.polaris.widget.setSize(size)
      setWidget(state)
    } catch {
      setWidget((current) => ({ ...current, size: previous }))
    }
  }

  // 描述：错误/不支持替换正常文案落同一行（alert 换色，全文另进 title）。
  const autoStartDesc = autoStart.error
    ? t('settings.autoStartError', { error: autoStart.error })
    : !autoStart.supported
      ? t('settings.autoStartUnsupported')
      : t('settings.autoStartDesc')

  const widgetDesc = !widget.enabled
    ? t('settings.widgetOff')
    : widget.fallback
      ? t('settings.widgetFallback')
      : widget.visible
        ? t('settings.widgetOn')
        : t('settings.widgetStarting')

  return (
    <section className="settings-card">
      <div className="settings-card-label">{t('settings.generalGroup')}</div>
      <SettingsRow title={t('settings.autoStart')} desc={autoStartDesc} alert={Boolean(autoStart.error) || !autoStart.supported}>
        <Switch
          checked={autoStart.enabled}
          label={t('settings.autoStart')}
          disabled={busy || !autoStart.supported}
          onToggle={() => void toggleAutoStart()}
        />
      </SettingsRow>
      <SettingsRow title={t('settings.tray')} desc={closeToTray ? t('settings.trayOn') : t('settings.trayOff')}>
        <Switch checked={closeToTray} label={t('settings.tray')} onToggle={() => void toggleCloseToTray()} />
      </SettingsRow>
      <SettingsRow
        title={t('settings.widget')}
        desc={widgetDesc}
        alert={widget.enabled && widget.fallback}
      >
        <Switch
          checked={widget.enabled}
          label={t('settings.widget')}
          onToggle={() => void toggleWidget()}
        />
      </SettingsRow>
      <SettingsRow title={t('settings.widgetSize')} desc={t('settings.widgetSizeDesc')}>
        <div
          className="settings-segmented"
          role="group"
          aria-label={t('settings.widgetSize')}
        >
          {WIDGET_SIZE_ORDER.map((size) => (
            <button
              key={size}
              type="button"
              className={`settings-segmented-item ${widget.size === size ? 'is-active' : ''}`}
              aria-pressed={widget.size === size}
              onClick={() => void changeWidgetSize(size)}
            >
              {t(WIDGET_SIZE_LABEL[size])}
            </button>
          ))}
        </div>
      </SettingsRow>
    </section>
  )
}
