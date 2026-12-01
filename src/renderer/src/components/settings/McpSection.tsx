import { useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import type { McpState } from '@shared/types'
import {
  MCP_CLIENT_TEMPLATES,
  maskMcpTokenForDisplay,
  type McpClientId,
  type McpClientTemplate
} from '@shared/mcpClients'
import { ConfirmDialog } from '../ConfirmDialog'
import { TriangleAlert } from '../Icon'
import { useT } from '../../stores/useLocaleStore'
import { SettingsRow, Switch } from './SettingsRow'

// 令牌盒与配置块共用同一个「前四后四」短掩码（sk- + 头 4 + 5 个星号 +
// 尾 4，见 shared/mcpClients.ts）。两个位置必须显示同一串，否则用户会以为
// 配置里的令牌和盒子里的不是同一个；中段永不上屏，复制/重置仍走完整 IPC。
function configForDisplay(client: McpClientTemplate, endpoint: string, token: string): string {
  return client.build(endpoint, maskMcpTokenForDisplay(token))
}

// 「本地 MCP 服务」：开关 + 访问令牌。令牌仅启用时展示（前四后四短掩码），
// 复制/重新生成走主进程 IPC，渲染层不落任何持久化。
export function McpSection() {
  const t = useT()
  const [mcp, setMcp] = useState<McpState>({
    enabled: false,
    running: false,
    endpoint: 'http://127.0.0.1:3737/mcp'
  })
  const [mcpToken, setMcpToken] = useState<string | null>(null)
  const [mcpTokenNotice, setMcpTokenNotice] = useState<{ text: string; error?: boolean } | null>(null)
  const [mcpTokenBusy, setMcpTokenBusy] = useState(false)
  const [mcpRegenConfirm, setMcpRegenConfirm] = useState(false)
  const mcpNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 客户端配置卡：默认 Claude Code；复制反馈与令牌行分开计时，互不打断。
  const [mcpClient, setMcpClient] = useState<McpClientId>(MCP_CLIENT_TEMPLATES[0].id)
  const [mcpConfigNotice, setMcpConfigNotice] = useState<{ text: string; error?: boolean } | null>(null)
  const mcpConfigNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeClient =
    MCP_CLIENT_TEMPLATES.find((client) => client.id === mcpClient) ?? MCP_CLIENT_TEMPLATES[0]

  useLayoutEffect(() => {
    let cancelled = false

    window.polaris.app
      .getMcp()
      .then(async (value) => {
        if (cancelled) return
        setMcp(value)
        if (value.enabled) {
          const token = await window.polaris.app.getMcpToken()
          if (!cancelled) setMcpToken(token)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setMcp((current) => ({ ...current, error: String(error) }))
        }
      })

    return () => {
      cancelled = true
      // 离开本页时收起提示并清定时器：下次进来是干净态。
      if (mcpNoticeTimer.current) {
        clearTimeout(mcpNoticeTimer.current)
        mcpNoticeTimer.current = null
      }
      if (mcpConfigNoticeTimer.current) {
        clearTimeout(mcpConfigNoticeTimer.current)
        mcpConfigNoticeTimer.current = null
      }
    }
  }, [])

  const toggleMcp = async () => {
    const next = !mcp.enabled
    setMcp((current) => ({ ...current, enabled: next, error: undefined }))
    try {
      setMcp(await window.polaris.app.setMcp(next))
      if (next) {
        // 首次启用主进程已生成 token，这里直接取回展示。
        setMcpToken(await window.polaris.app.getMcpToken())
      } else {
        setMcpToken(null)
        setMcpTokenNotice(null)
        setMcpConfigNotice(null)
      }
    } catch {
      setMcp((current) => ({ ...current, enabled: !next }))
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

  // 客户端配置卡自己的反馈槽：复用令牌行的静默状态行模式，但独立计时。
  const flashMcpConfigNotice = (text: string, error = false) => {
    if (mcpConfigNoticeTimer.current) clearTimeout(mcpConfigNoticeTimer.current)
    setMcpConfigNotice({ text, error })
    mcpConfigNoticeTimer.current = setTimeout(() => setMcpConfigNotice(null), 2600)
  }

  // 复制的是完整令牌：屏幕上的掩码只用于展示，剪贴板永远落明文。
  const copyMcpConfig = async () => {
    if (!mcpToken) return
    try {
      await navigator.clipboard.writeText(activeClient.build(mcp.endpoint, mcpToken))
      flashMcpConfigNotice(t('settings.mcpConfigCopied'))
    } catch {
      flashMcpConfigNotice(t('settings.mcpTokenCopyFailed'), true)
    }
  }

  const regenerateMcpToken = async () => {
    setMcpRegenConfirm(false)
    setMcpTokenBusy(true)
    try {
      setMcpToken(await window.polaris.app.regenerateMcpToken())
      flashMcpNotice(t('settings.mcpTokenRegenerated'))
    } catch (error) {
      flashMcpNotice(String(error), true)
    } finally {
      setMcpTokenBusy(false)
    }
  }

  // 描述：启动失败替换端点落同一行（alert 换色 + title 全文），条件错误行零增高。
  const mcpFailed = mcp.enabled && Boolean(mcp.error)
  const mcpDesc = mcpFailed
    ? t('settings.mcpError', { error: mcp.error ?? '' })
    : mcp.enabled
      ? mcp.endpoint
      : t('settings.mcpOff')
  const mcpStatus = !mcp.enabled
    ? t('settings.mcpStatusOff')
    : mcp.error
      ? t('settings.mcpStatusFailed')
      : mcp.running
        ? t('settings.mcpStatusRunning')
        : t('settings.mcpStatusEnabled')

  // 掩码串同时供令牌盒与配置块展示；复制路径另行使用完整的 mcpToken。
  const maskedToken = mcpToken ? maskMcpTokenForDisplay(mcpToken) : ''
  const displayConfig = mcpToken
    ? configForDisplay(activeClient, mcp.endpoint, mcpToken)
    : ''

  return (
    <>
      <section className="settings-card">
        {/* 先讲清楚这服务能做什么、边界在哪：下面才有「启不启用」这个决定。 */}
        <p className="mcp-intro">{t('settings.mcpIntro')}</p>
        <SettingsRow
          title={
            <span className="settings-title-with-status">
              {t('settings.mcpEnable')}
              <span
                className={`settings-status-chip ${mcpFailed ? 'is-error' : mcp.enabled ? 'is-ok' : 'is-off'}`}
              >
                {mcpStatus}
              </span>
            </span>
          }
          desc={mcpDesc}
          alert={mcpFailed}
        >
          <Switch checked={mcp.enabled} label={t('settings.mcp')} onToggle={() => void toggleMcp()} />
        </SettingsRow>
      </section>

      {/* 令牌独立成卡：复制/重置是访问凭据，不该和服务开关混在一行里。 */}
      {mcp.enabled && mcpToken && (
        <section className="settings-card mcp-token-card">
          <div className="settings-card-label">{t('settings.mcpTokenSection')}</div>
          <div className="mcp-security-warning" role="note">
            <TriangleAlert size={14} aria-hidden="true" />
            <span>{t('settings.mcpSecurityWarning')}</span>
          </div>
          <div className="mcp-token">
            <div className="mcp-token-row">
              <code
                className="mcp-token-box"
                aria-label={t('settings.mcpToken')}
                title={t('settings.mcpTokenDescFull')}
              >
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
                <button className="backup-btn" onClick={() => void copyMcpToken()}>
                  {t('settings.mcpTokenCopy')}
                </button>
                <button
                  className="backup-btn backup-btn--danger"
                  onClick={() => setMcpRegenConfirm(true)}
                  disabled={mcpTokenBusy}
                >
                  {t('settings.mcpTokenRegenerate')}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 客户端配置卡：只在服务启用且令牌已取回时出现。一段配置 + 一键复制，
          把「知道 MCP 配置格式」这道门槛从用户身上拿走；令牌屏幕上仍是掩码，
          复制时才写完整值（与令牌盒同一契约）。 */}
      {mcp.enabled && mcpToken && (
        <section className="settings-card mcp-config-card">
          <div className="mcp-config-head">
            <div className="mcp-config-head-text">
              <div className="settings-row-title">{t('settings.mcpClients')}</div>
              <div className="settings-row-desc">{t('settings.mcpClientsDesc')}</div>
            </div>
            <button
              className="backup-btn backup-btn--small mcp-config-copy"
              onClick={() => void copyMcpConfig()}
            >
              {t('settings.mcpConfigCopy')}
            </button>
          </div>
          <div className="mcp-client-tabs" role="tablist" aria-label={t('settings.mcpClients')}>
            {MCP_CLIENT_TEMPLATES.map((client) => {
              const active = client.id === activeClient.id
              return (
                <button
                  key={client.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`mcp-client-tab ${active ? 'is-active' : ''}`}
                  onClick={() => setMcpClient(client.id)}
                >
                  {t(client.labelKey)}
                </button>
              )
            })}
          </div>
          <div className="mcp-config-path">{t(activeClient.pathKey)}</div>
          <pre className="mcp-config-code">{displayConfig}</pre>
          <div
            className={mcpConfigNotice?.error ? 'settings-error' : 'settings-hint'}
            role={mcpConfigNotice?.error ? 'alert' : 'status'}
          >
            {mcpConfigNotice?.text ?? t('settings.mcpConfigMasked')}
          </div>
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
