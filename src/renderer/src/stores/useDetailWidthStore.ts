import { create } from 'zustand'

// 宽屏详情栏的宽度偏好：拖动左缘调整，双击恢复默认。纯视图偏好，住
// localStorage，不进 meta 表也不走 IPC（与侧栏折叠同一档）。

const STORAGE_KEY = 'polaris-detail-width'

export const DETAIL_WIDTH_DEFAULT = 360
export const DETAIL_WIDTH_MIN = 320
export const DETAIL_WIDTH_MAX = 720
// 主区（侧栏 + 任务区）保底宽度：窗口再窄，详情也不该把任务列表挤没。
const MAIN_MIN_WIDTH = 640
// 宽屏（≥1440）改用「视口 − 侧栏 − 主区 720」：避免 1440 下详情拖到 720
// 时主区只剩 468。窄于 1440 仍走原 640 保底（1280 窗口可拖到 640）。
const WIDE_VIEWPORT = 1440
const WIDE_MAIN_MIN_WIDTH = 720
const SIDEBAR_WIDTH = 252
const SIDEBAR_COLLAPSED = 60

function currentSidebarWidth(): number {
  const body = document.querySelector('.app-body')
  return body?.classList.contains('sidebar-collapsed') ? SIDEBAR_COLLAPSED : SIDEBAR_WIDTH
}

export function clampDetailWidth(
  value: number,
  viewport = window.innerWidth,
  sidebarWidth = currentSidebarWidth()
): number {
  const budget =
    viewport >= WIDE_VIEWPORT ? viewport - sidebarWidth - WIDE_MAIN_MIN_WIDTH : viewport - MAIN_MIN_WIDTH
  const max = Math.max(DETAIL_WIDTH_MIN, Math.min(DETAIL_WIDTH_MAX, budget))
  return Math.round(Math.min(max, Math.max(DETAIL_WIDTH_MIN, value)))
}

function readStored(): number {
  try {
    const raw = Number(localStorage.getItem(STORAGE_KEY))
    // 只夹到绝对上下限，不按启动瞬间的视口夹：窄窗启动时把 720 夹成 640
    // 会把偏好永久写成小值，窗口再放大也回不来。当前视口的夹取交给 CSS
    // （渲染）与用户改宽时的 setWidth。
    if (Number.isFinite(raw) && raw > 0) {
      return Math.round(Math.min(DETAIL_WIDTH_MAX, Math.max(DETAIL_WIDTH_MIN, raw)))
    }
  } catch {
    // 存储不可用时用默认值。
  }
  return DETAIL_WIDTH_DEFAULT
}

type DetailWidthState = {
  width: number
  /** persist=false 用于拖动过程：只改内存，松手时再写 localStorage。 */
  setWidth: (width: number, persist?: boolean) => void
}

export const useDetailWidthStore = create<DetailWidthState>((set, get) => ({
  width: readStored(),

  setWidth: (width, persist = true) => {
    const next = clampDetailWidth(width)
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, String(next))
      } catch {
        // 存储不可用时仅本次会话生效。
      }
    }
    if (next !== get().width) set({ width: next })
  }
}))