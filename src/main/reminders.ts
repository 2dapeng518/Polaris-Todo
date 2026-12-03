import { BrowserWindow, powerMonitor, screen } from 'electron'
import log from 'electron-log/main'
import { join } from 'node:path'
import { getCurrentLocale } from './locale'
import { getNextReminderAt, listDueReminders, markTaskReminded } from './db'
import { themeBackgroundColor } from './theme'

// 30 秒轮询让提醒最多晚半分钟。现在改为「最近一条 remind_at 精确定时」+
// 5 秒兜底轮询：用户改任务、导入备份后由 IPC 主动 kick，正常路径按毫秒级
// 对准 remind_at；兜底轮询只负责外部改动/时钟漂移，窗口最多晚 5 秒。
const FALLBACK_POLL_MS = 5_000
const MAX_TIMER_MS = 60_000
const MIN_RETRY_MS = 250
const TIMER_SLOP_MS = 20

let started = false
let nextTimer: ReturnType<typeof setTimeout> | null = null
let startDelayTimer: ReturnType<typeof setTimeout> | null = null
let fallbackTimer: ReturnType<typeof setInterval> | null = null
let reminderWindow: BrowserWindow | null = null
let currentTaskId: string | null = null
const reminderQueue: string[] = []

const onResume = (): void => checkRemindersNow()

export function startReminderScheduler(): void {
  if (started) return
  started = true
  // 启动后缓 4 秒再补查：让主窗口/托盘先就位；已经在等待的提醒不会和
  // 启动页抢焦点。之后由精确定时器接管。
  startDelayTimer = setTimeout(checkRemindersNow, 4_000)
  fallbackTimer = setInterval(checkRemindersNow, FALLBACK_POLL_MS)
  powerMonitor.on('resume', onResume)
}

/** 退出收尾：先停掉所有定时器与监听，再关库。否则已排队的精确定时器会在
 *  closeDatabase() 之后晚到一拍，抛 "database connection is not open"
 *  （dev 退出日志里见过）。 */
export function stopReminderScheduler(): void {
  if (!started) return
  started = false
  if (startDelayTimer) {
    clearTimeout(startDelayTimer)
    startDelayTimer = null
  }
  if (fallbackTimer) {
    clearInterval(fallbackTimer)
    fallbackTimer = null
  }
  if (nextTimer) {
    clearTimeout(nextTimer)
    nextTimer = null
  }
  powerMonitor.off('resume', onResume)
}

export function checkRemindersNow(): void {
  // stop 之后仍可能有已进入事件队列的回调；直接返回，别再摸已关闭的库。
  if (!started) return
  // 调度检查会被 IPC 写入口同步调用；这里任何异常都不能冒泡成「任务保存
  // 失败」——写入已提交，渲染层却回滚是最坏的结果。记日志，等下一轮兜底。
  try {
    const now = new Date()
    const nowIso = now.toISOString()

    for (const task of listDueReminders(nowIso)) {
      enqueueReminder(task.id)
    }
    scheduleNext()
  } catch (error) {
    log.error('Polaris reminder check failed:', error)
  }
}

/** 任务写入口调用：create/update/delete/import 之后立刻重算下一条提醒。
 *  没有这层 kick，新建的提醒要等兜底轮询才会被看到。 */
export function rescheduleReminderScheduler(): void {
  if (!started) return
  checkRemindersNow()
}

/** 对准最近一条未提醒任务设一次性定时器；到期前 20ms 留出时钟粒度余量。
 *  有提醒窗开着且下一条已到期时不再空转——它要么已在队列里，要么会被
 *  5 秒兜底轮询入队，等当前窗关闭后补弹。 */
function scheduleNext(): void {
  if (!started) return
  if (nextTimer) {
    clearTimeout(nextTimer)
    nextTimer = null
  }
  const next = getNextReminderAt()
  if (!next) return
  const nextMs = Date.parse(next)
  if (!Number.isFinite(nextMs)) return
  const delay = nextMs - Date.now()
  if (delay <= 0 && reminderWindow && !reminderWindow.isDestroyed()) return
  const wait =
    delay <= 0
      ? MIN_RETRY_MS
      : Math.min(delay + TIMER_SLOP_MS, MAX_TIMER_MS)
  nextTimer = setTimeout(() => {
    nextTimer = null
    checkRemindersNow()
  }, wait)
}

function enqueueReminder(taskId: string): void {
  if (currentTaskId === taskId || reminderQueue.includes(taskId)) return

  if (reminderWindow && !reminderWindow.isDestroyed()) {
    reminderQueue.push(taskId)
    return
  }

  openReminderWindow(taskId)
}

export function openReminderWindow(taskId: string): void {
  if (reminderWindow && !reminderWindow.isDestroyed()) {
    if (currentTaskId !== taskId && !reminderQueue.includes(taskId)) {
      reminderQueue.push(taskId)
    }
    return
  }

  currentTaskId = taskId
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const { x, y, width, height } = display.workArea
  const windowWidth = 420
  const windowHeight = 212

  reminderWindow = new BrowserWindow({
    width: windowWidth,
    height: windowHeight,
    x: Math.round(x + width - windowWidth - 24),
    y: Math.round(y + height - windowHeight - 24),
    // thickFrame stays at its default true: Windows 11 DWM uses it to draw the
    // rounded corners and the native shadow. Do not set transparent or
    // thickFrame:false — the renderer already fills the window edge to edge.
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    movable: true,
    show: false,
    backgroundColor: themeBackgroundColor(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  reminderWindow.setAlwaysOnTop(true, 'floating')
  // Mark only once the reminder is actually on screen, so a window that fails
  // to load (or the app quitting first) leaves the reminder pending.
  reminderWindow.once('ready-to-show', () => {
    markTaskReminded(taskId, new Date().toISOString())
    reminderWindow?.show()
  })
  reminderWindow.on('closed', () => {
    reminderWindow = null
    currentTaskId = null
    const next = reminderQueue.shift()
    // 队列里有下一条：按原节奏补弹。队列空时补一次检查，接住「窗口开着
    // 期间刚到期、但还没被兜底轮询入队」的任务。
    if (next) setTimeout(() => openReminderWindow(next), 350)
    else setTimeout(checkRemindersNow, 0)
  })

  // A failed main-frame load never fires ready-to-show: the reminder stays
  // unmarked (still pending) but the dead window keeps currentTaskId set, so the
  // dedup in enqueueReminder blocks re-opening until an app restart. Destroy the
  // dead window so 'closed' clears the slot and the next scheduler tick re-opens
  // the still-pending reminder. Ignore -3 (ABORTED), like the main window does.
  const win = reminderWindow
  win.webContents.on('did-fail-load', (_event, errorCode, _description, _url, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return
    if (!win.isDestroyed()) win.destroy()
  })

  const hash = `reminder/${encodeURIComponent(taskId)}`
  const locale = getCurrentLocale()
  if (process.env['ELECTRON_RENDERER_URL']) {
    const base = process.env['ELECTRON_RENDERER_URL']
    const url = `${base}${base.includes('?') ? '&' : '?'}locale=${locale}#${hash}`
    void reminderWindow.loadURL(url)
  } else {
    void reminderWindow.loadFile(join(__dirname, '../renderer/index.html'), { hash, query: { locale } })
  }
}

export function dismissReminder(): void {
  reminderWindow?.close()
}

export function getReminderWindow(): BrowserWindow | null {
  return reminderWindow
}