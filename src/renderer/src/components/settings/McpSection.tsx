import { useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { AnimatePresence } from 'motion/react'
import type { McpState } from '@shared/types'
import {
  MCP_CLIENT_TEMPLATES,
  MCP_SERVER_KEY,
  maskMcpTokenForDisplay,
  type McpClientId,
  type McpClientTemplate
} from '@shared/mcpClients'
import { ConfirmDialog } from '../ConfirmDialog'
import { CheckCircle2 } from '../Icon'
import { useT } from '../../stores/useLocaleStore'
import { SettingsRow, Switch } from './SettingsRow'

// 屏幕上的配置片段永远用占位符：把掩码塞进 JSON 会得到一份「看起来能直接粘」
// 的假配置，手动复制后 401——比不显示更危险。复制按钮点击时才用完整令牌生成。
const TOKEN_PLACEHOLDER = '<token>'
const MCP_CLIENT_STORAGE_KEY = 'polaris-mcp-client'

function configForDisplay(client: McpClientTemplate, endpoint: string): string {
  return client.build(endpoint, TOKEN_PLACEHOLDER)
}

// 页签是纯视图偏好：跟随 useCalendarStore / useSidebarStore 的先例住
// localStorage，不进 meta 表，也不触发 revision。
function initialClient(): McpClientId {
  const stored = localStorage.getItem(MCP_CLIENT_STORAGE_KEY)
  return MCP_CLIENT_TEMPLATES.some((client) => client.id === stored)
    ? (stored as McpClientId)
    : MCP_CLIENT_TEMPLATES[0].id
}

function endpointHost(endpoint: string): string {
  return endpoint.replace(/^https?:\/\//, '').replace(/\/mcp$/, '')
}

// 「本地 MCP 服务」：服务开关 + 令牌行 + 客户端配置。两张卡按任务分层——
// 「允不允许」和「接到哪个工具」；令牌是服务的属性，不再单独占一张卡。
export function McpSection() {
  const t = useT()
  const [mcp, setMcp] = useState<McpState>({
    enabled: false,
    running: false,
    endpoint: 'http://127.0.0.1:3737/mcp'
  })
  const [mcpLoaded, setMcpLoaded] = useState(false)
  const [mcpLoadError, setMcpLoadError] = useState<string | null>(null)
  const [mcpActionFailed, setMcpActionFailed] = useState(false)
  const [mcpToggling, setMcpToggling] = useState(false)
  const [mcpToken, setMcpToken] = useState<string | null>(null)
  const [mcpTokenError, setMcpTokenError] = useState(false)
  const [mcpTokenBusy, setMcpTokenBusy] = useState(false)
  const [mcpTokenNotice, setMcpTokenNotice] = useState<{ text: string; error?: boolean } | null>(null)
  const [mcpRegenConfirm, setMcpRegenConfirm] = useState(false)
  const mcpNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  // 客户端配置卡：默认 Claude Code；页签选择持久化，切走再回来不会重置。
  const [mcpClient, setMcpClient] = useState<McpClientId>(initialClient)
  const [configExpanded, setConfigExpanded] = useState(false)
  const [configCopyState, setConfigCopyState] = useState<'idle' | 'copied' | 'error'>('idle')
  const configCopyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const activeClient =
    MCP_CLIENT_TEMPLATES.find((client) => client.id === mcpClient) ?? MCP_CLIENT_TEMPLATES[0]

  // 令牌读取失败是独立错误面：服务可能已经开着，只是凭据读不出来。绝不能
  // 因此回滚开关，也不能把它伪装成「启动失败」。
  const loadToken = async () => {
    setMcpTokenError(false)
    try {
      const token = await window.polaris.app.getMcpToken()
      if (!mountedRef.current) return
      setMcpToken(token)
    } catch {
      if (!mountedRef.current) return
      setMcpToken(null)
      setMcpTokenError(true)
    }
  }

  const refreshMcp = async () => {
    setMcpLoaded(false)
    setMcpLoadError(null)
    setMcpActionFailed(false)
    try {
      let value = await window.polaris.app.getMcp()
      if (!mountedRef.current) return
      // 开机恢复监听时 listen 回调也可能还没跑完：等它落定再展示状态。
      if (value.enabled && !value.running && !value.error) {
        const settled = await waitForServiceSettled()
        if (!mountedRef.current) return
        if (settled) value = settled
      }
      setMcp(value)
      setMcpLoaded(true)
      if (value.enabled) {
        await loadToken()
      } else {
        setMcpToken(null)
        setMcpTokenError(false)
      }
    } catch (error) {
      if (!mountedRef.current) return
      setMcpLoaded(true)
      setMcpLoadError(String(error))
    }
  }

  // setMcp 返回时 listen 回调通常还没跑完（running 仍在下一 tick 置位）。
  // 开关后短暂等一次真实状态，让 chip 从「启动中」落到「运行中 / 启动失败」，
  // 而不是停在一个永远不会自己更新的中间态。
  const waitForServiceSettled = async (): Promise<McpState | null> => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const state = await window.polaris.app.getMcp()
      if (!mountedRef.current) return null
      if (state.running || state.error || !state.enabled) return state
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    return null
  }

  useLayoutEffect(() => {
    mountedRef.current = true
    void refreshMcp()

    return () => {
      mountedRef.current = false
      if (mcpNoticeTimer.current) {
        clearTimeout(mcpNoticeTimer.current)
        mcpNoticeTimer.current = null
      }
      if (configCopyTimer.current) {
        clearTimeout(configCopyTimer.current)
        configCopyTimer.current = null
      }
    }
    // 只在挂载时读一次；重试走 refreshMcp。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleMcp = async () => {
    if (!mcpLoaded || mcpLoadError || mcpToggling) return
    const next = !mcp.enabled
    setMcpToggling(true)
    setMcpActionFailed(false)
    setMcp((current) => ({ ...current, enabled: next, error: undefined }))
    try {
      const state = await window.polaris.app.setMcp(next)
      if (!mountedRef.current) return
      // 启动是异步的：等 running/error 落定再更新 chip，避免「启动中」僵住。
      const settled = next && !state.running && !state.error ? await waitForServiceSettled() : null
      setMcp(settled ?? state)
      if (next) {
        // 令牌读取失败只影响令牌行，不回滚开关。
        await loadToken()
      } else {
        setMcpToken(null)
        setMcpTokenError(false)
        setMcpTokenNotice(null)
        setConfigCopyState('idle')
      }
    } catch {
      if (!mountedRef.current) return
      // 只有 setMcp 本身失败才回滚；开关始终表达用户意图。
      setMcp((current) => ({ ...current, enabled: !next }))
      setMcpActionFailed(true)
    } finally {
      if (mountedRef.current) setMcpToggling(false)
    }
  }

  const retryService = async () => {
    if (mcpToggling) return
    setMcpToggling(true)
    setMcpActionFailed(false)
    try {
      const state = await window.polaris.app.setMcp(true)
      if (!mountedRef.current) return
      const settled = !state.running && !state.error ? await waitForServiceSettled() : null
      setMcp(settled ?? state)
      await loadToken()
    } catch {
      if (!mountedRef.current) return
      setMcpActionFailed(true)
    } finally {
      if (mountedRef.current) setMcpToggling(false)
    }
  }

  // 复制/重新生成的短暂反馈：沿用备份区 settings-hint 的静默状态行模式。
  const flashMcpNotice = (text: string, error = false) => {
    if (mcpNoticeTimer.current) clearTimeout(mcpNoticeTimer.current)
    setMcpTokenNotice({ text, error })
    mcpNoticeTimer.current = setTimeout(() => setMcpTokenNotice(null), 2600)
  }

  const copyMcpToken = async () => {
    if (!mcpToken) return
    try {
      await navigator.clipboard.writeText(mcpToken)
      flashMcpNotice(t('settings.mcpTokenCopied'))
    } catch {
      flashMcpNotice(t('settings.mcpTokenCopyFailed'), true)
    }
  }

  // 页签切换：复制反馈属于上一个客户端，切走就清掉，避免「已复制」错认。
  const selectClient = (id: McpClientId) => {
    if (id === mcpClient) return
    setMcpClient(id)
    localStorage.setItem(MCP_CLIENT_STORAGE_KEY, id)
    setConfigCopyState('idle')
    if (configCopyTimer.current) {
      clearTimeout(configCopyTimer.current)
      configCopyTimer.current = null
    }
  }

  // 分段控件键盘模型：左右循环、Home/End 跳到两端，选中即跟随焦点。
  const onClientKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = MCP_CLIENT_TEMPLATES.length
    let next = index
    if (event.key === 'ArrowLeft') next = (index - 1 + count) % count
    else if (event.key === 'ArrowRight') next = (index + 1) % count
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = count - 1
    else return
    event.preventDefault()
    selectClient(MCP_CLIENT_TEMPLATES[next].id)
    tabRefs.current[next]?.focus()
  }

  // 屏幕上是占位符，剪贴板永远落完整令牌。
  const copyMcpConfig = async () => {
    if (!mcpToken) return
    if (configCopyTimer.current) clearTimeout(configCopyTimer.current)
    try {
      await navigator.clipboard.writeText(activeClient.build(mcp.endpoint, mcpToken))
      setConfigCopyState('copied')
    } catch {
      setConfigCopyState('error')
    }
    configCopyTimer.current = setTimeout(() => setConfigCopyState('idle'), 2600)
  }

  const regenerateMcpToken = async () => {
    setMcpRegenConfirm(false)
    setMcpTokenBusy(true)
    try {
      const token = await window.polaris.app.regenerateMcpToken()
      if (!mountedRef.current) return
      setMcpToken(token)
      setMcpTokenError(false)
      setConfigCopyState('idle')
      if (configCopyTimer.current) {
        clearTimeout(configCopyTimer.current)
        configCopyTimer.current = null
      }
      flashMcpNotice(t('settings.mcpTokenRegenerated'))
    } catch {
      if (!mountedRef.current) return
      flashMcpNotice(t('settings.mcpTokenRegenerateFailed'), true)
    } finally {
      if (mountedRef.current) setMcpTokenBusy(false)
    }
  }

  const mcpFailed = mcpLoaded && !mcpLoadError && mcp.enabled && Boolean(mcp.error)
  const mcpAlert = Boolean(mcpLoadError) || mcpActionFailed || mcpFailed
  const showRetry = Boolean(mcpLoadError) || mcpFailed

  // 状态 chip 只在启用/读取阶段出现；关闭态不重复说「已关闭」，开关自己会讲。
  const status = !mcpLoaded
    ? { text: t('settings.mcpStatusLoading'), tone: 'is-off' }
    : mcpLoadError
      ? { text: t('settings.mcpStatusError'), tone: 'is-error' }
      : mcp.enabled
        ? mcp.error
          ? { text: t('settings.mcpStatusFailed'), tone: 'is-error' }
          : mcp.running
            ? { text: t('settings.mcpStatusRunning'), tone: 'is-ok' }
            : { text: t('settings.mcpStatusStarting'), tone: 'is-off' }
        : null

  const mcpDesc = !mcpLoaded
    ? t('settings.mcpLoadingDesc')
    : mcpLoadError
      ? t('settings.mcpStateLoadFailed')
      : !mcp.enabled
        ? mcpActionFailed
          ? t('settings.mcpActionFailed')
          : t('settings.mcpOff')
        : mcp.error
          ? t('settings.mcpError', { error: mcp.error })
          : mcpActionFailed
            ? t('settings.mcpActionFailed')
            : mcp.running
              ? mcp.endpoint
              : t('settings.mcpStarting')

  const maskedToken = mcpToken ? maskMcpTokenForDisplay(mcpToken) : ''
  const displayConfig = configForDisplay(activeClient, mcp.endpoint)
  const configSummary = `${MCP_SERVER_KEY} · ${endpointHost(mcp.endpoint)} · Bearer ${TOKEN_PLACEHOLDER}`

  return (
    <>
      {/* 先讲清楚这服务能做什么、边界在哪：下面才有「允不允许」这个决定。 */}
      <p className="mcp-intro">{t('settings.mcpIntro')}</p>

      <section className="settings-card">
        <SettingsRow
          title={
            <span className="settings-title-with-status">
              {t('settings.mcpEnable')}
              {status && (
                <span className={`settings-status-chip ${status.tone}`}>{status.text}</span>
              )}
            </span>
          }
          desc={mcpDesc}
          alert={mcpAlert}
          descId="mcp-service-desc"
        >
          <div className="mcp-row-actions">
            {showRetry && (
              <button
                type="button"
                className="backup-btn backup-btn--small"
                onClick={() => void (mcpLoadError ? refreshMcp() : retryService())}
                disabled={mcpToggling}
              >
                {t('settings.mcpRetry')}
              </button>
            )}
            <Switch
              checked={mcp.enabled}
              label={t('settings.mcpEnable')}
              describedBy="mcp-service-desc"
              disabled={!mcpLoaded || Boolean(mcpLoadError) || mcpToggling}
              onToggle={() => void toggleMcp()}
            />
          </div>
        </SettingsRow>

        {/* 令牌是服务的一个属性：并入服务卡，用分隔线隔开，不再单独成卡。 */}
        {mcp.enabled && (
          <div className="mcp-token">
            <div className="mcp-token-row">
              <span className="sr-only">{t('settings.mcpTokenSection')}: </span>
              {mcpToken ? (
                <>
                  <code className="mcp-token-box" title={t('settings.mcpTokenDescFull')}>
                    {maskedToken}
                  </code>
                  <div
                    className={`mcp-token-slot ${mcpTokenNotice?.error ? 'settings-error' : 'settings-hint'}`}
                    role={mcpTokenNotice?.error ? 'alert' : 'status'}
                    title={mcpTokenNotice?.text ?? t('settings.mcpTokenDesc')}
                  >
                    {mcpTokenNotice?.text ?? t('settings.mcpTokenDesc')}
                  </div>
                  <div className="mcp-token-actions">
                    <button type="button" className="backup-btn" onClick={() => void copyMcpToken()}>
                      {t('settings.mcpTokenCopy')}
                    </button>
                    <button
                      type="button"
                      className="backup-btn backup-btn--danger"
                      onClick={() => setMcpRegenConfirm(true)}
                      disabled={mcpTokenBusy}
                      aria-busy={mcpTokenBusy}
                    >
                      {mcpTokenBusy
                        ? t('settings.mcpTokenRegenerating')
                        : t('settings.mcpTokenRegenerate')}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div
                    className={`mcp-token-slot ${mcpTokenError ? 'settings-error' : 'settings-hint'}`}
                    role={mcpTokenError ? 'alert' : 'status'}
                  >
                    {mcpTokenError
                      ? t('settings.mcpTokenLoadFailed')
                      : t('settings.mcpTokenLoading')}
                  </div>
                  {mcpTokenError && (
                    <div className="mcp-token-actions">
                      <button
                        type="button"
                        className="backup-btn backup-btn--small"
                        onClick={() => void loadToken()}
                      >
                        {t('settings.mcpRetry')}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 客户端配置卡：默认给摘要，展开才看完整片段；复制始终可用，且剪贴板
          里是完整令牌——屏幕上不出现一份可手动复制的假配置。 */}
      {mcp.enabled && mcpToken && (
        <section className="settings-card mcp-config-card">
          <div className="mcp-config-head">
            <div className="mcp-config-head-text">
              <div className="settings-row-title">{t('settings.mcpClients')}</div>
              <div className="settings-row-desc">{t('settings.mcpClientsDesc')}</div>
            </div>
          </div>
          <div className="mcp-client-tabs" role="group" aria-label={t('settings.mcpClients')}>
            {MCP_CLIENT_TEMPLATES.map((client, index) => {
              const active = client.id === activeClient.id
              return (
                <button
                  key={client.id}
                  ref={(node) => {
                    tabRefs.current[index] = node
                  }}
                  type="button"
                  aria-pressed={active}
                  tabIndex={active ? 0 : -1}
                  className={`mcp-client-tab ${active ? 'is-active' : ''}`}
                  onClick={() => selectClient(client.id)}
                  onKeyDown={(event) => onClientKeyDown(event, index)}
                >
                  {t(client.labelKey)}
                </button>
              )
            })}
          </div>
          <div className="mcp-config-path">{t(activeClient.pathKey)}</div>
          <div className="mcp-config-box">
            <div className="mcp-config-toolbar">
              <code className="mcp-config-summary" title={configSummary}>
                {configSummary}
              </code>
              <button
                type="button"
                className="mcp-config-expand"
                aria-expanded={configExpanded}
                aria-controls={configExpanded ? 'mcp-config-full' : undefined}
                onClick={() => setConfigExpanded((current) => !current)}
              >
                {configExpanded ? t('settings.mcpConfigHide') : t('settings.mcpConfigShow')}
              </button>
              <button
                type="button"
                className={`backup-btn backup-btn--small backup-btn--primary mcp-config-copy ${
                  configCopyState === 'error' ? 'is-error' : ''
                }`}
                onClick={() => void copyMcpConfig()}
              >
                {configCopyState === 'copied' ? (
                  <>
                    <CheckCircle2 size={12} aria-hidden="true" />
                    {t('settings.mcpConfigCopiedShort')}
                  </>
                ) : configCopyState === 'error' ? (
                  t('settings.mcpConfigCopyFailed')
                ) : (
                  t('settings.mcpConfigCopy')
                )}
              </button>
            </div>
            {configExpanded && (
              <pre
                id="mcp-config-full"
                className="mcp-config-code"
                tabIndex={0}
                aria-label={t('settings.mcpClients')}
              >
                {displayConfig}
              </pre>
            )}
          </div>
          <div className="mcp-config-foot">{t('settings.mcpConfigMasked')}</div>
          <span className="sr-only" role="status">
            {configCopyState === 'copied'
              ? t('settings.mcpConfigCopied')
              : configCopyState === 'error'
                ? t('settings.mcpTokenCopyFailed')
                : ''}
          </span>
        </section>
      )}

      {/* 重新生成令牌的二次确认：旧客户端配置立即失效，属破坏性动作。 */}
      <AnimatePresence>
        {mcpRegenConfirm && (
          <ConfirmDialog
            message={t('settings.mcpTokenRegenConfirm')}
            confirmLabel={t('settings.mcpTokenRegenerate')}
            onConfirm={() => void regenerateMcpToken()}
            onClose={() => setMcpRegenConfirm(false)}
          />
        )}
      </AnimatePresence>
    </>
  )
}