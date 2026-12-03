// 日历订阅的拉取与解析（主进程唯一 owner）：
// - URL 源只在用户添加并启用的前提下联网；没有 URL 源时整个应用零请求。
// - 失败保留旧缓存，只记 last_error，等下一轮重试；离线不影响任务功能。
// - 本地文件源读用户选的 .ics，不复制文件、不联网。
import { app, dialog, net } from 'electron'
import log from 'electron-log/main'
import { readFile, stat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { ICS_MAX_BYTES, parseIcs, type IcsParseResult } from '../shared/icsImport'
import { translate } from '../shared/i18n'
import type { CalendarImportResult, CalendarSource } from '../shared/types'
import { getCurrentLocale } from './locale'
import {
  createCalendarSource,
  getCalendarSource,
  listCalendarSources,
  replaceCalendarEvents,
  setCalendarSourceError
} from './db'

const FETCH_TIMEOUT_MS = 15_000
const REFRESH_TICK_MS = 30 * 60 * 1000
const STARTUP_DELAY_MS = 8_000

type FetchedIcs = { text: string; etag: string | null; lastModified: string | null }

async function readLocalIcs(path: string): Promise<FetchedIcs> {
  const info = await stat(path)
  if (!info.isFile()) throw new Error('不是文件')
  if (info.size > ICS_MAX_BYTES) throw new Error('文件超过 10 MB')
  return { text: await readFile(path, 'utf8'), etag: null, lastModified: null }
}

async function fetchUrlIcs(source: CalendarSource): Promise<FetchedIcs> {
  const url = source.url ?? ''
  if (!/^https?:\/\//i.test(url)) throw new Error('订阅地址必须是 http(s)')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await net.fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        // 只带版本标识；不发送任何本地数据或凭据。
        'User-Agent': `Polaris/${app.getVersion()}`,
        Accept: 'text/calendar, text/plain, */*'
      },
      signal: controller.signal
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)

    const length = Number.parseInt(response.headers.get('content-length') ?? '0', 10)
    if (Number.isFinite(length) && length > ICS_MAX_BYTES) throw new Error('文件超过 10 MB')
    const text = await response.text()
    if (text.length > ICS_MAX_BYTES) throw new Error('文件超过 10 MB')

    return {
      text,
      etag: response.headers.get('etag'),
      lastModified: response.headers.get('last-modified')
    }
  } finally {
    clearTimeout(timer)
  }
}

function fetchSource(source: CalendarSource): Promise<FetchedIcs> {
  return source.kind === 'file'
    ? readLocalIcs(source.filePath ?? '')
    : fetchUrlIcs(source)
}

/** 内容闸门：正文必须以 BEGIN:VCALENDAR 开头（允许 BOM 与前导空白）。
 *  Cloudflare 挑战页 / 登录页 / 错误页都是 HTML，这一步必须拦下，
 *  否则会解析出 0 个事件却显示「同步成功」——静默吞错。 */
function assertIcsText(text: string): void {
  const trimmed = text.replace(/^\uFEFF/, '').trimStart()
  if (!/^BEGIN:VCALENDAR/i.test(trimmed)) {
    throw new Error(translate(getCurrentLocale(), 'settings.calendarErrorNotIcs'))
  }
}

/** 刷新一个源：成功整源替换事件并清错误；失败保留旧事件、写错误状态。 */
export async function refreshCalendarSource(id: string): Promise<CalendarSource> {
  const source = getCalendarSource(id)
  if (!source) throw new Error('订阅不存在')
  const checkedAt = new Date().toISOString()

  try {
    const fetched = await fetchSource(source)
    assertIcsText(fetched.text)
    const parsed = parseIcs(fetched.text)
    replaceCalendarEvents(id, parsed.events, {
      checkedAt,
      etag: fetched.etag,
      lastModified: fetched.lastModified
    })
    if (parsed.warnings.length > 0) {
      log.warn(
        `calendar source "${source.name}": ${parsed.events.length} events, ${parsed.skipped} skipped, ${parsed.warnings.length} warnings`
      )
    }
    return getCalendarSource(id) ?? source
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    log.warn(`calendar source "${source.name}" refresh failed: ${message}`)
    return setCalendarSourceError(id, checkedAt, message)
  }
}

/** 手动批量刷新（设置页「全部刷新」）；串行执行，避免并发拉爆订阅源。 */
export async function refreshAllCalendarSources(): Promise<CalendarSource[]> {
  const sources = listCalendarSources()
  for (const source of sources) {
    if (source.enabled) await refreshCalendarSource(source.id)
  }
  return listCalendarSources()
}

/** 原生选文件导入：创建 kind='file' 源并立即解析。取消返回 source=null。 */
export async function importCalendarFile(): Promise<CalendarImportResult> {
  const picked = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'iCalendar', extensions: ['ics', 'ical'] }]
  })
  if (picked.canceled || picked.filePaths.length === 0) {
    return { source: null, imported: 0, skipped: 0, warnings: [] }
  }

  const filePath = picked.filePaths[0]
  const base = basename(filePath, extname(filePath)) || '本地日历'
  const source = createCalendarSource({
    name: base.slice(0, 80),
    kind: 'file',
    filePath,
    color: '#5EEAD4',
    refreshHours: 0
  })

  const checkedAt = new Date().toISOString()
  const fetched = await readLocalIcs(filePath)
  assertIcsText(fetched.text)
  const parsed: IcsParseResult = parseIcs(fetched.text)
  replaceCalendarEvents(source.id, parsed.events, {
    checkedAt,
    etag: null,
    lastModified: null
  })

  return {
    source: getCalendarSource(source.id) ?? source,
    imported: parsed.events.length,
    skipped: parsed.skipped,
    warnings: parsed.warnings
  }
}

let schedulerStarted = false

/** 启动后延迟一次 + 每 30 分钟检查到期源；只碰启用的 URL 源（refreshHours>0）。 */
export function startCalendarRefreshScheduler(): void {
  if (schedulerStarted) return
  schedulerStarted = true

  const tick = async (): Promise<void> => {
    // 冒烟/截图环境绝不联网：自动刷新整轮跳过，本地文件源仍可手动刷新。
    if (process.env.POLARIS_SMOKE || process.env.POLARIS_SHOT) return
    try {
      const now = Date.now()
      const due = listCalendarSources().filter((source) => {
        if (!source.enabled || source.kind !== 'url' || source.refreshHours <= 0) return false
        if (!source.lastCheckedAt) return true
        const checked = Date.parse(source.lastCheckedAt)
        if (Number.isNaN(checked)) return true
        return now - checked >= source.refreshHours * 60 * 60 * 1000
      })
      for (const source of due) {
        await refreshCalendarSource(source.id)
      }
    } catch (error) {
      log.warn('calendar refresh tick failed:', error)
    }
  }

  setTimeout(() => void tick(), STARTUP_DELAY_MS)
  setInterval(() => void tick(), REFRESH_TICK_MS)
}
