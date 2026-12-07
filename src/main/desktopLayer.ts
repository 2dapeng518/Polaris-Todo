// Windows 桌面层贴片：把 Electron 窗口变成 Progman 的子窗口。
//
// Electron 没有「贴到桌面」的公开 API，这里经 koffi 直呼 user32：
// - SendMessage(Progman, 0x052C) 让 Explorer 准备好桌面宿主；
// - 给窗口补 WS_CHILD 后 SetParent 到 Progman（本机 Windows 11 26300 上
//   SetParent 不会自动补 WS_CHILD，必须显式设置）；
// - 位置/尺寸用 SetWindowPos 的父窗口坐标系（物理像素），不走 Electron 的
//   setBounds（它对子窗口的 DIP/屏幕坐标语义不可靠）。
// Explorer 重启会销毁 Progman，连带销毁子窗口；widgetWindow.ts 负责重建。

import log from 'electron-log/main'

type KoffiModule = typeof import('koffi')

let koffiModule: KoffiModule | null = null

/** 延迟到真正启用小组件时再加载原生 FFI：没开小组件时启动链零感知，
 *  koffi 平台包缺失也只降级为浮窗，不影响主程序。 */
function loadKoffi(): KoffiModule {
  if (!koffiModule) {
    koffiModule = require('koffi') as KoffiModule
  }
  return koffiModule
}

const WS_CHILD = 0x40000000
const WS_POPUP = 0x80000000
const GWL_STYLE = -16
const SWP_NOSIZE = 0x0001
const SWP_NOACTIVATE = 0x0010
const SWP_SHOWWINDOW = 0x0040
const SW_SHOWNOACTIVATE = 4
const VK_LBUTTON = 0x01

type Hwnd = bigint

type NativeApi = {
  FindWindowA: (className: string | null, windowName: string | null) => Hwnd
  SendMessageA: (hwnd: Hwnd, msg: number, wParam: number, lParam: number) => Hwnd
  SetParent: (child: Hwnd, parent: Hwnd) => Hwnd
  GetParent: (hwnd: Hwnd) => Hwnd
  GetAncestor: (hwnd: Hwnd, flags: number) => Hwnd
  SetWindowLongPtrA: (hwnd: Hwnd, index: number, value: number) => Hwnd
  GetWindowLongPtrA: (hwnd: Hwnd, index: number) => Hwnd
  ShowWindow: (hwnd: Hwnd, command: number) => boolean
  SetWindowPos: (
    hwnd: Hwnd,
    insertAfter: Hwnd,
    x: number,
    y: number,
    cx: number,
    cy: number,
    flags: number
  ) => boolean
  IsWindow: (hwnd: Hwnd) => boolean
  GetClientRect: (hwnd: Hwnd, rect: Buffer) => boolean
  GetWindowRect: (hwnd: Hwnd, rect: Buffer) => boolean
  ScreenToClient: (hwnd: Hwnd, point: Buffer) => boolean
  GetAsyncKeyState: (key: number) => number
}

let native: NativeApi | null = null
let nativeLoaded = false

function loadNative(): NativeApi | null {
  if (nativeLoaded) return native
  nativeLoaded = true
  if (process.platform !== 'win32') return null
  try {
    const user32 = loadKoffi().load('user32.dll')
    native = {
      FindWindowA: user32.func(
        'void *__stdcall FindWindowA(const char *lpClassName, const char *lpWindowName)'
      ),
      SendMessageA: user32.func(
        'intptr_t __stdcall SendMessageA(void *hWnd, unsigned int msg, uintptr_t wParam, intptr_t lParam)'
      ),
      SetParent: user32.func('void *__stdcall SetParent(void *hWndChild, void *hWndNewParent)'),
      GetParent: user32.func('void *__stdcall GetParent(void *hWnd)'),
      GetAncestor: user32.func('void *__stdcall GetAncestor(void *hWnd, unsigned int flags)'),
      SetWindowLongPtrA: user32.func(
        'intptr_t __stdcall SetWindowLongPtrA(void *hWnd, int nIndex, intptr_t dwNewLong)'
      ),
      GetWindowLongPtrA: user32.func(
        'intptr_t __stdcall GetWindowLongPtrA(void *hWnd, int nIndex)'
      ),
      ShowWindow: user32.func('bool __stdcall ShowWindow(void *hWnd, int nCmdShow)'),
      SetWindowPos: user32.func(
        'bool __stdcall SetWindowPos(void *hWnd, void *hWndInsertAfter, int X, int Y, int cx, int cy, unsigned int uFlags)'
      ),
      IsWindow: user32.func('bool __stdcall IsWindow(void *hWnd)'),
      GetClientRect: user32.func('bool __stdcall GetClientRect(void *hWnd, void *lpRect)'),
      GetWindowRect: user32.func('bool __stdcall GetWindowRect(void *hWnd, void *lpRect)'),
      ScreenToClient: user32.func('bool __stdcall ScreenToClient(void *hWnd, void *lpPoint)'),
      GetAsyncKeyState: user32.func('short __stdcall GetAsyncKeyState(int vKey)')
    }
  } catch (error) {
    log.warn('Desktop layer unavailable: failed to load user32 through koffi', error)
    native = null
  }
  return native
}

function findProgman(): Hwnd | null {
  const api = loadNative()
  if (!api) return null
  try {
    const hwnd = api.FindWindowA('Progman', null)
    return hwnd && hwnd !== 0n ? hwnd : null
  } catch {
    return null
  }
}

export type DesktopAttachResult =
  | { ok: true; progman: Hwnd }
  | { ok: false; reason: string; progman?: null }

/**
 * 把窗口挂到桌面层。失败时恢复原样式并退回顶层窗口，调用方据此降级为浮窗。
 * 注意：成功后窗口坐标变成 Progman 的客户区坐标，后续只能用 place()。
 */
export function attachToDesktop(hwnd: Hwnd): DesktopAttachResult {
  const api = loadNative()
  if (!api) return { ok: false, reason: 'unsupported-platform' }
  const progman = findProgman()
  if (!progman) return { ok: false, reason: 'no-progman' }

  try {
    // 让 Explorer 生成桌面宿主窗口；本机 Windows 11 上 Progman 已带 DefView，
    // 这条消息是给旧版层级准备的，失败也不影响后续 SetParent。
    api.SendMessageA(progman, 0x052c, 0, 0)

    const originalStyle = Number(api.GetWindowLongPtrA(hwnd, GWL_STYLE))
    api.SetWindowLongPtrA(hwnd, GWL_STYLE, (originalStyle & ~WS_POPUP) | WS_CHILD)
    api.SetParent(hwnd, progman)
    const parent = api.GetParent(hwnd)
    if (parent !== progman) {
      api.SetParent(hwnd, 0n)
      api.SetWindowLongPtrA(hwnd, GWL_STYLE, originalStyle)
      return { ok: false, reason: 'set-parent-failed' }
    }
    api.ShowWindow(hwnd, SW_SHOWNOACTIVATE)
    return { ok: true, progman }
  } catch (error) {
    log.warn('Desktop layer attach failed:', error)
    return { ok: false, reason: 'native-error' }
  }
}

/** 退回顶层窗口（降级浮窗、退出前清理）。窗口通常马上销毁，失败只留痕。 */
export function detachFromDesktop(hwnd: Hwnd): void {
  const api = loadNative()
  if (!api) return
  try {
    api.SetParent(hwnd, 0n)
    const style = Number(api.GetWindowLongPtrA(hwnd, GWL_STYLE))
    api.SetWindowLongPtrA(hwnd, GWL_STYLE, style & ~WS_CHILD)
  } catch {
    // 窗口可能已随父窗口销毁；退出路径不因清理失败中断。
  }
}

export function isAttachedToDesktop(hwnd: Hwnd): boolean {
  const api = loadNative()
  if (!api) return false
  const progman = findProgman()
  if (!progman) return false
  try {
    return api.GetParent(hwnd) === progman
  } catch {
    return false
  }
}

export function isNativeWindow(hwnd: Hwnd): boolean {
  const api = loadNative()
  if (!api) return false
  try {
    return api.IsWindow(hwnd)
  } catch {
    return false
  }
}

/** Progman 客户区尺寸（物理像素）。多屏时可能只覆盖主屏，调用方负责降级。 */
export function getDesktopClientSize(): { width: number; height: number } | null {
  const api = loadNative()
  const progman = findProgman()
  if (!api || !progman) return null
  try {
    const rect = Buffer.alloc(16)
    if (!api.GetClientRect(progman, rect)) return null
    return { width: rect.readInt32LE(8), height: rect.readInt32LE(12) }
  } catch {
    return null
  }
}

/** 物理屏幕坐标 → Progman 客户区坐标。 */
export function screenToDesktopClient(
  x: number,
  y: number
): { x: number; y: number } | null {
  const api = loadNative()
  const progman = findProgman()
  if (!api || !progman) return null
  try {
    const point = Buffer.alloc(8)
    point.writeInt32LE(Math.round(x), 0)
    point.writeInt32LE(Math.round(y), 4)
    if (!api.ScreenToClient(progman, point)) return null
    return { x: point.readInt32LE(0), y: point.readInt32LE(4) }
  } catch {
    return null
  }
}

/** 物理屏幕坐标下的窗口外框。子窗口的 GetWindowRect 仍返回屏幕坐标。 */
export function getWindowScreenRect(
  hwnd: Hwnd
): { left: number; top: number; width: number; height: number } | null {
  const api = loadNative()
  if (!api) return null
  try {
    const rect = Buffer.alloc(16)
    if (!api.GetWindowRect(hwnd, rect)) return null
    const left = rect.readInt32LE(0)
    const top = rect.readInt32LE(4)
    return {
      left,
      top,
      width: rect.readInt32LE(8) - left,
      height: rect.readInt32LE(12) - top
    }
  } catch {
    return null
  }
}

/** 在父窗口坐标系里移动（不改尺寸、不抢焦点、保持可见）。 */
export function placeOnDesktop(hwnd: Hwnd, x: number, y: number): void {
  const api = loadNative()
  if (!api) return
  try {
    api.SetWindowPos(
      hwnd,
      0n, // HWND_TOP：同级子窗口最上层，保证压在桌面图标之上
      Math.round(x),
      Math.round(y),
      0,
      0,
      SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW
    )
  } catch (error) {
    log.warn('Desktop layer move failed:', error)
  }
}

/** 在父窗口坐标系里改尺寸（位置一并给，物理像素）。 */
export function resizeOnDesktop(
  hwnd: Hwnd,
  x: number,
  y: number,
  width: number,
  height: number
): void {
  const api = loadNative()
  if (!api) return
  try {
    api.SetWindowPos(
      hwnd,
      0n,
      Math.round(x),
      Math.round(y),
      Math.round(width),
      Math.round(height),
      SWP_NOACTIVATE | SWP_SHOWWINDOW
    )
  } catch (error) {
    log.warn('Desktop layer resize failed:', error)
  }
}

/** 拖动收尾用：左键是否仍按着。主进程轮询，不依赖渲染层一定能收到 pointerup。 */
export function isPrimaryButtonDown(): boolean {
  const api = loadNative()
  if (!api) return false
  try {
    return (api.GetAsyncKeyState(VK_LBUTTON) & 0x8000) !== 0
  } catch {
    return false
  }
}

export function isDesktopLayerAvailable(): boolean {
  return loadNative() !== null
}

/** Explorer 是否已经重建出桌面宿主（Progman）。重启恢复时用来判断重试时机。 */
export function hasDesktopHost(): boolean {
  return findProgman() !== null
}