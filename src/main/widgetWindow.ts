// 桌面小组件的唯一 owner：一扇贴到桌面层（Progman 子窗口）的无边框卡片窗。
//
// 生命周期与设置窗相反：默认不启用；启用才建窗，关闭即销毁，不后台预热。
// 主窗口进托盘时小组件必须继续存在，所以它不能以主窗口为 parent。
// Explorer 重启会连带销毁 Progman 的子窗口：closed 事件里等桌面宿主回来后
// 重建；贴片失败则降级为置顶浮窗，功能不消失。

import { BrowserWindow, screen, type WebContents } from 'electron'
import { join } from 'node:path'
import log from 'electron-log/main'
import type { WidgetState } from '../shared/types'
import { getMeta, setMeta } from './db'
import {
  attachToDesktop,
  detachFromDesktop,
  getDesktopClientSize,
  getWindowScreenRect,
  hasDesktopHost,
  isAttachedToDesktop,
  isNativeWindow,
  isPrimaryButtonDown,
  placeOnDesktop,
  resizeOnDesktop,
  screenToDesktopClient
} from './desktopLayer'
import { getCurrentLocale } from './locale'
import { refreshTrayMenu } from './tray'
import {
  WIDGET_SIZE_HEIGHTS,
  WIDGET_SIZE_ORDER,
  WIDGET_WIDTH,
  isWidgetSize,
  type WidgetSize
} from '../shared/widgetSettings'

const WIDGET_MARGIN = 24
const ENABLED_KEY = 'widget_enabled'
const SIZE_KEY = 'widget_size'
const BOUNDS_KEY = 'widget_bounds'
const DRAG_INTERVAL_MS = 16
const WATCHDOG_MS = 5000
const RESTORE_DELAY_MS = 900
const MIN_RESIZE_HEIGHT = 260
const MAX_RESIZE_HEIGHT = 760

type WidgetBounds = { x: number; y: number; width: number; height: number }
type ResizeAnchor = 'top' | 'bottom'

let widgetWindow: BrowserWindow | null = null
let widgetHwnd: bigint | null = null
let widgetSize: WidgetSize = 'standard'
let enabled = false
let attached = false
let fallback = false
let quitting = false
let sessionSuspended = false
let consecutiveLoadFailures = 0
let watchdog: NodeJS.Timeout | null = null
let recreateTimer: NodeJS.Timeout | null = null
let dragTimer: NodeJS.Timeout | null = null
let dragStartCursor: { x: number; y: number } | null = null
let dragStartWindow: { x: number; y: number } | null = null
let dragWindow: BrowserWindow | null = null
let dragHwnd: bigint | null = null
let resizeTimer: NodeJS.Timeout | null = null
let resizeStartCursorY = 0
let resizeStartHeight = 0
let resizeLiveHeight = 0
let resizeWindow: BrowserWindow | null = null

function currentSize(): { width: number; height: number } {
  return { width: WIDGET_WIDTH, height: WIDGET_SIZE_HEIGHTS[widgetSize] }
}

function defaultBounds(): WidgetBounds {
  const area = screen.getPrimaryDisplay().workArea
  const { width, height } = currentSize()
  return {
    x: Math.round(area.x + area.width - width - WIDGET_MARGIN),
    y: Math.round(area.y + area.height - height - WIDGET_MARGIN),
    width,
    height
  }
}

function clampBounds(bounds: WidgetBounds): WidgetBounds {
  const display = screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y })
  const area = display.workArea
  const x = Math.min(Math.max(bounds.x, area.x), area.x + Math.max(0, area.width - bounds.width))
  const y = Math.min(Math.max(bounds.y, area.y), area.y + Math.max(0, area.height - bounds.height))
  return { ...bounds, x: Math.round(x), y: Math.round(y) }
}

function loadBounds(): WidgetBounds {
  const raw = getMeta(BOUNDS_KEY)
  const { width, height } = currentSize()
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<WidgetBounds>
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
        return clampBounds({
          x: parsed.x,
          y: parsed.y,
          width,
          height
        })
      }
    } catch {
      // 损坏的布局偏好直接回默认位置，不影响任务数据。
    }
  }
  return defaultBounds()
}

function saveBounds(bounds: WidgetBounds): void {
  try {
    setMeta(BOUNDS_KEY, JSON.stringify(clampBounds(bounds)))
  } catch (error) {
    log.warn('Failed to save widget bounds:', error)
  }
}

/** 贴片模式下窗口坐标是 Progman 客户区（物理像素），先 DIP → 物理 → 客户区。 */
function placeAttached(bounds: WidgetBounds): void {
  const hwnd = widgetHwnd
  if (!hwnd || !isNativeWindow(hwnd)) return
  const point = screen.dipToScreenPoint({ x: bounds.x, y: bounds.y })
  const client = screenToDesktopClient(point.x, point.y)
  if (!client) {
    log.warn('Desktop layer: ScreenToClient failed')
    return
  }
  const size = getWindowScreenRect(hwnd)
  const area = getDesktopClientSize()
  let x = client.x
  let y = client.y
  if (size && area) {
    // Progman 的客户区可能只覆盖主屏；多屏时先夹在主屏内，避免窗口贴到不可见区域。
    x = Math.max(0, Math.min(x, area.width - size.width))
    y = Math.max(0, Math.min(y, area.height - size.height))
  }
  placeOnDesktop(hwnd, x, y)

  const actual = getWindowScreenRect(hwnd)
  if (actual) {
    const dip = screen.screenToDipPoint({ x: actual.left, y: actual.top })
    saveBounds({ ...bounds, x: dip.x, y: dip.y })
  }
}

function attachAndShow(window: BrowserWindow): void {
  if (window.isDestroyed() || !enabled) return
  const hwnd = window.getNativeWindowHandle().readBigUInt64LE(0)
  const result = attachToDesktop(hwnd)
  if (!result.ok) {
    attached = false
    fallback = true
    log.warn('Desktop layer unavailable; falling back to a floating widget:', result.reason)
    window.setAlwaysOnTop(true)
    const bounds = loadBounds()
    window.setPosition(bounds.x, bounds.y)
    window.showInactive()
    startWatchdog()
    return
  }

  widgetHwnd = hwnd
  attached = true
  fallback = false
  window.setAlwaysOnTop(false)
  placeAttached(loadBounds())
  window.showInactive()
  startWatchdog()
}

function createWidgetWindow(): BrowserWindow | null {
  if (widgetWindow && !widgetWindow.isDestroyed()) return widgetWindow
  const bounds = loadBounds()
  const { width, height } = currentSize()
  const window = new BrowserWindow({
    width,
    height,
    x: bounds.x,
    y: bounds.y,
    frame: false,
    thickFrame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // 桌面被其他窗口盖住时 Chromium 会节流定时器；小组件要在回到桌面时
      // 已经是新数据，轮询不能被降频。
      backgroundThrottling: false
    }
  })

  widgetWindow = window
  widgetHwnd = null
  attached = false
  fallback = false

  window.on('close', (event) => {
    if (quitting) return
    // 无边框窗没有系统关闭按钮；Alt+F4 也按「用户关闭小组件」处理，
    // 不留下一个「已启用但窗口消失」的悬空状态。
    event.preventDefault()
    void setWidgetEnabled(false)
  })

  window.on('closed', () => {
    if (widgetWindow === window) widgetWindow = null
    widgetHwnd = null
    attached = false
    fallback = false
    stopDrag()
    stopResize()
    stopWatchdog()
    if (quitting || !enabled || sessionSuspended) return
    // Explorer 重启：Progman 被销毁，子窗口随父窗口一起没了。等宿主回来再重建。
    scheduleRecreate(0)
  })

  window.webContents.on('render-process-gone', () => {
    if (quitting || !enabled) return
    log.warn('Widget renderer gone; recreating')
    destroyWidgetWindow()
    scheduleRecreate(0)
  })

  window.webContents.on('did-finish-load', () => {
    consecutiveLoadFailures = 0
  })

  window.webContents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    if (!isMainFrame || code === -3) return
    consecutiveLoadFailures += 1
    log.warn('Widget failed to load:', code, description, `attempt ${consecutiveLoadFailures}`)
    if (!window.isDestroyed()) window.destroy()
    // 连续加载失败（坏安装/缺前端包）不要每 1.2s 重试到天荒地老：
    // 三次即关闭小组件，托盘勾选同步回未启用。
    if (consecutiveLoadFailures >= 3) {
      log.error('Widget failed to load repeatedly; turning the widget off')
      void setWidgetEnabled(false)
    }
  })

  window.once('ready-to-show', () => {
    if (!enabled || window.isDestroyed()) {
      return
    }
    attachAndShow(window)
  })

  const hash = '/widget'
  const locale = getCurrentLocale()
  if (process.env['ELECTRON_RENDERER_URL']) {
    const base = process.env['ELECTRON_RENDERER_URL']
    void window.loadURL(`${base}${base.includes('?') ? '&' : '?'}locale=${locale}#${hash}`)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'), { hash, query: { locale } })
  }
  return window
}

function stopWatchdog(): void {
  if (watchdog) {
    clearInterval(watchdog)
    watchdog = null
  }
}

function startWatchdog(): void {
  stopWatchdog()
  watchdog = setInterval(() => {
    if (!enabled || quitting) return
    const hwnd = widgetHwnd
    if (!hwnd || !isNativeWindow(hwnd)) {
      handleParentLoss()
      return
    }
    if (attached && !isAttachedToDesktop(hwnd)) handleParentLoss()
  }, WATCHDOG_MS)
}

function handleParentLoss(): void {
  log.warn('Widget lost its desktop host; recreating')
  destroyWidgetWindow()
  scheduleRecreate(0)
}

function clearRecreateTimer(): void {
  if (recreateTimer) {
    clearTimeout(recreateTimer)
    recreateTimer = null
  }
}

function scheduleRecreate(attempt: number): void {
  if (quitting || !enabled || sessionSuspended || recreateTimer) return
  const delay = attempt === 0 ? 1200 : 800
  recreateTimer = setTimeout(() => {
    recreateTimer = null
    if (quitting || !enabled) return
    // Explorer 正在重启时 Progman 可能还没回来；最多等约 10s 再尝试建窗
    // （建窗失败会自然降级为浮窗）。
    if (!hasDesktopHost() && attempt < 12) {
      scheduleRecreate(attempt + 1)
      return
    }
    createWidgetWindow()
  }, delay)
}

function ensureWidgetCreated(): void {
  if (!enabled) return
  if (widgetWindow && !widgetWindow.isDestroyed()) return
  createWidgetWindow()
}

function destroyWidgetWindow(): void {
  stopDrag()
  stopResize()
  stopWatchdog()
  const window = widgetWindow
  widgetWindow = null
  widgetHwnd = null
  attached = false
  fallback = false
  if (!window || window.isDestroyed()) return
  try {
    window.destroy()
  } catch (error) {
    log.warn('Failed to destroy widget window:', error)
  }
}

export function initWidgetWindow(): void {
  const storedSize = getMeta(SIZE_KEY)
  widgetSize = isWidgetSize(storedSize) ? storedSize : 'standard'
  enabled = getMeta(ENABLED_KEY) === '1'
}

/** 启动恢复：等主窗口交出首帧后再建小组件，不抢启动链的 CPU。 */
export function restoreWidgetIfEnabled(): void {
  sessionSuspended = false
  if (!enabled) return
  clearRecreateTimer()
  recreateTimer = setTimeout(() => {
    recreateTimer = null
    if (enabled && !quitting) createWidgetWindow()
  }, RESTORE_DELAY_MS)
}

export function getWidgetState(): WidgetState {
  return {
    enabled,
    visible: Boolean(widgetWindow && !widgetWindow.isDestroyed() && widgetWindow.isVisible()),
    attached: Boolean(attached && widgetHwnd && isNativeWindow(widgetHwnd)),
    fallback: Boolean(fallback && widgetWindow && !widgetWindow.isDestroyed()),
    size: widgetSize
  }
}

export async function setWidgetEnabled(next: boolean): Promise<WidgetState> {
  // 用户在本次会话里重新操作开关：解除「随主窗关闭而挂起」的状态。
  sessionSuspended = false
  if (next === enabled) {
    if (next) ensureWidgetCreated()
    return getWidgetState()
  }
  enabled = next
  try {
    setMeta(ENABLED_KEY, next ? '1' : '0')
  } catch (error) {
    log.warn('Failed to persist widget enabled state:', error)
  }
  if (next) {
    ensureWidgetCreated()
  } else {
    destroyWidgetWindow()
    clearRecreateTimer()
  }
  // 开关可能来自托盘、设置页或卡片右上角 ×：任一来源都要让托盘勾选回到真实值。
  refreshTrayMenu()
  return getWidgetState()
}

/** 当前窗口的实际 DIP 高度（原生 rect 或 Electron bounds）。 */
function widgetWindowHeightDip(): number | null {
  const window = widgetWindow
  if (attached && widgetHwnd && isNativeWindow(widgetHwnd)) {
    const rect = getWindowScreenRect(widgetHwnd)
    if (!rect) return null
    const top = screen.screenToDipPoint({ x: rect.left, y: rect.top })
    const bottom = screen.screenToDipPoint({ x: rect.left, y: rect.top + rect.height })
    return bottom.y - top.y
  }
  return window && !window.isDestroyed() ? window.getBounds().height : null
}

function nearestPresetSize(height: number): WidgetSize {
  let best: WidgetSize = WIDGET_SIZE_ORDER[0]
  let bestDistance = Math.abs(WIDGET_SIZE_HEIGHTS[best] - height)
  for (const size of WIDGET_SIZE_ORDER.slice(1)) {
    const distance = Math.abs(WIDGET_SIZE_HEIGHTS[size] - height)
    if (distance < bestDistance) {
      best = size
      bestDistance = distance
    }
  }
  return best
}

/** 改高度；anchor=bottom 给设置/菜单换档（底边不动），anchor=top 给底边拖拽
 *  与松手吸附（顶边不动）。persist=false 只在拖拽预览里用，避免每 16ms 写一次
 *  meta。 */
function resizeWidgetWindowTo(height: number, anchor: ResizeAnchor, persist: boolean): void {
  const window = widgetWindow
  if (!window || window.isDestroyed()) return
  const width = WIDGET_WIDTH

  if (attached && widgetHwnd && isNativeWindow(widgetHwnd)) {
    const rect = getWindowScreenRect(widgetHwnd)
    if (!rect) return
    const topLeft = screen.screenToDipPoint({ x: rect.left, y: rect.top })
    const bottom = screen.screenToDipPoint({ x: rect.left, y: rect.top + rect.height })
    const currentHeight = bottom.y - topLeft.y
    const display = screen.getDisplayNearestPoint({ x: topLeft.x, y: topLeft.y })
    const maxHeight = Math.max(
      MIN_RESIZE_HEIGHT,
      display.workArea.y + display.workArea.height - topLeft.y
    )
    // 顶边不动时只夹高度，不夹 y；否则 clampBounds 会在放不下时把顶边往上推。
    const appliedHeight = anchor === 'top' ? Math.min(height, maxHeight) : height
    const nextY = anchor === 'bottom' ? topLeft.y + currentHeight - appliedHeight : topLeft.y
    const bounds =
      anchor === 'bottom'
        ? clampBounds({ x: topLeft.x, y: nextY, width, height: appliedHeight })
        : { x: topLeft.x, y: topLeft.y, width, height: appliedHeight }
    const point = screen.dipToScreenPoint({ x: bounds.x, y: bounds.y })
    const bottomRight = screen.dipToScreenPoint({ x: bounds.x + width, y: bounds.y + appliedHeight })
    const client = screenToDesktopClient(point.x, point.y)
    if (!client) return
    const physicalWidth = bottomRight.x - point.x
    let physicalHeight = bottomRight.y - point.y
    const area = getDesktopClientSize()
    let x = client.x
    let y = client.y
    if (area) {
      x = Math.max(0, Math.min(x, area.width - physicalWidth))
      if (anchor === 'top') {
        // 顶边不动时只能把高度夹到桌面客户区的下缘，不能把顶边推上去。
        if (y + physicalHeight > area.height) {
          physicalHeight = Math.max(0, area.height - y)
        }
      } else {
        y = Math.max(0, Math.min(y, area.height - physicalHeight))
      }
    }
    resizeOnDesktop(widgetHwnd, x, y, physicalWidth, physicalHeight)
    if (!persist) return
    const actual = getWindowScreenRect(widgetHwnd)
    if (actual) {
      const dip = screen.screenToDipPoint({ x: actual.left, y: actual.top })
      saveBounds({ x: dip.x, y: dip.y, width, height: appliedHeight })
    }
    return
  }

  const current = window.getBounds()
  const nextY = anchor === 'bottom' ? current.y + current.height - height : current.y
  const display = screen.getDisplayNearestPoint({ x: current.x, y: nextY })
  const area = display.workArea
  const maxHeight = Math.max(MIN_RESIZE_HEIGHT, area.y + area.height - nextY)
  const appliedHeight = Math.min(height, maxHeight)
  const bounds =
    anchor === 'bottom'
      ? clampBounds({ x: current.x, y: nextY, width, height: appliedHeight })
      : { x: current.x, y: nextY, width, height: appliedHeight }
  window.setBounds(bounds)
  if (persist) saveBounds(bounds)
}

function applyWidgetSize(next: WidgetSize, anchor: ResizeAnchor): void {
  stopResize()
  widgetSize = next
  try {
    setMeta(SIZE_KEY, next)
  } catch (error) {
    log.warn('Failed to persist widget size:', error)
  }
  resizeWidgetWindowTo(WIDGET_SIZE_HEIGHTS[next], anchor, true)
}

export async function setWidgetSize(next: WidgetSize): Promise<WidgetState> {
  if (!isWidgetSize(next) || next === widgetSize) return getWidgetState()
  applyWidgetSize(next, 'bottom')
  return getWidgetState()
}

/** 底边拖拽：主进程轮询光标算高度；松手吸附到最近档位（顶边不动）。 */
export function startWidgetResize(): void {
  const window = widgetWindow
  if (!window || window.isDestroyed() || resizeTimer || dragTimer) return
  const height = widgetWindowHeightDip()
  if (height === null) return
  const cursor = screen.getCursorScreenPoint()
  resizeStartCursorY = cursor.y
  resizeStartHeight = height
  resizeLiveHeight = height
  resizeWindow = window
  resizeTimer = setInterval(tickResize, DRAG_INTERVAL_MS)
}

function tickResize(): void {
  const window = resizeWindow
  if (!window || window.isDestroyed()) {
    stopResize()
    return
  }
  if (process.platform === 'win32' && !isPrimaryButtonDown()) {
    finishResize()
    return
  }
  const cursor = screen.getCursorScreenPoint()
  const nextHeight = Math.max(
    MIN_RESIZE_HEIGHT,
    Math.min(MAX_RESIZE_HEIGHT, Math.round(resizeStartHeight + (cursor.y - resizeStartCursorY)))
  )
  if (nextHeight === resizeLiveHeight) return
  resizeLiveHeight = nextHeight
  resizeWidgetWindowTo(nextHeight, 'top', false)
}

function finishResize(): void {
  if (!resizeTimer) return
  stopResize()
  const height = widgetWindowHeightDip()
  if (height === null) return
  applyWidgetSize(nearestPresetSize(height), 'top')
}

function stopResize(): void {
  if (resizeTimer) {
    clearInterval(resizeTimer)
    resizeTimer = null
  }
  resizeWindow = null
  resizeStartCursorY = 0
  resizeStartHeight = 0
  resizeLiveHeight = 0
}

export function endWidgetResize(): void {
  finishResize()
}

/** 「关窗即退出」时调用：销毁窗口但保留 meta 开关，下次启动仍恢复。
 *  与 prepareWidgetForQuit 的区别是不把整条重建链关死，只是本次会话挂起。 */
export function suspendWidgetForSession(): void {
  sessionSuspended = true
  destroyWidgetWindow()
  clearRecreateTimer()
}

export async function toggleWidget(): Promise<WidgetState> {
  return setWidgetEnabled(!enabled)
}

export function isWidgetWebContents(contents: WebContents): boolean {
  return Boolean(widgetWindow && !widgetWindow.isDestroyed() && widgetWindow.webContents === contents)
}

export function getWidgetWindow(): BrowserWindow | null {
  return widgetWindow && !widgetWindow.isDestroyed() ? widgetWindow : null
}

/** 主题切换会遍历所有窗口刷 backgroundColor；小组件是透明窗，必须跳过。 */
export function isWidgetBrowserWindow(window: BrowserWindow): boolean {
  return Boolean(widgetWindow && !widgetWindow.isDestroyed() && widgetWindow === window)
}

export function startWidgetDrag(): void {
  const window = widgetWindow
  if (!window || window.isDestroyed() || dragTimer || resizeTimer) return
  const cursor = screen.getCursorScreenPoint()
  dragStartCursor = { x: cursor.x, y: cursor.y }
  dragWindow = window
  dragHwnd = attached ? widgetHwnd : null

  if (dragHwnd) {
    const rect = getWindowScreenRect(dragHwnd)
    if (!rect) {
      dragHwnd = null
    } else {
      const dip = screen.screenToDipPoint({ x: rect.left, y: rect.top })
      dragStartWindow = { x: dip.x, y: dip.y }
    }
  }
  if (!dragStartWindow) {
    const [x, y] = window.getPosition()
    dragStartWindow = { x, y }
  }

  dragTimer = setInterval(tickDrag, DRAG_INTERVAL_MS)
}

function tickDrag(): void {
  if (!dragStartCursor || !dragStartWindow || !dragWindow || dragWindow.isDestroyed()) {
    stopDrag()
    return
  }
  // Windows 上主进程自己判断左键；其他平台靠渲染层的 pointerup 收尾。
  if (process.platform === 'win32' && !isPrimaryButtonDown()) {
    stopDrag(true)
    return
  }
  const cursor = screen.getCursorScreenPoint()
  const { width, height } = currentSize()
  const next = clampBounds({
    x: dragStartWindow.x + (cursor.x - dragStartCursor.x),
    y: dragStartWindow.y + (cursor.y - dragStartCursor.y),
    width,
    height
  })
  const hwnd = dragHwnd
  if (hwnd && isNativeWindow(hwnd)) {
    const point = screen.dipToScreenPoint({ x: next.x, y: next.y })
    const client = screenToDesktopClient(point.x, point.y)
    if (!client) return
    const size = getWindowScreenRect(hwnd)
    const area = getDesktopClientSize()
    if (size && area) {
      placeOnDesktop(
        hwnd,
        Math.max(0, Math.min(client.x, area.width - size.width)),
        Math.max(0, Math.min(client.y, area.height - size.height))
      )
    } else {
      placeOnDesktop(hwnd, client.x, client.y)
    }
    return
  }
  dragWindow.setPosition(Math.round(next.x), Math.round(next.y))
}

function stopDrag(save = false): void {
  if (dragTimer) {
    clearInterval(dragTimer)
    dragTimer = null
  }
  const window = dragWindow
  const hwnd = dragHwnd
  dragStartCursor = null
  dragStartWindow = null
  dragWindow = null
  dragHwnd = null
  if (!save || !window || window.isDestroyed()) return

  if (hwnd && isNativeWindow(hwnd)) {
    const rect = getWindowScreenRect(hwnd)
    if (rect) {
      const dip = screen.screenToDipPoint({ x: rect.left, y: rect.top })
      const { width, height } = currentSize()
      saveBounds({ x: dip.x, y: dip.y, width, height })
      return
    }
  }
  const [x, y] = window.getPosition()
  const { width, height } = currentSize()
  saveBounds({ x, y, width, height })
}

export function endWidgetDrag(): void {
  stopDrag(true)
}

/** 应用退出：不再重建，也不等 Explorer 的父窗口链式销毁。 */
export function prepareWidgetForQuit(): void {
  quitting = true
  stopDrag()
  stopResize()
  stopWatchdog()
  clearRecreateTimer()
  const window = widgetWindow
  widgetWindow = null
  widgetHwnd = null
  attached = false
  fallback = false
  if (!window || window.isDestroyed()) return
  try {
    if (window.isDestroyed()) return
    detachFromDesktop(window.getNativeWindowHandle().readBigUInt64LE(0))
    window.destroy()
  } catch {
    // 父窗口可能已销毁，退出路径不因此中断。
  }
}