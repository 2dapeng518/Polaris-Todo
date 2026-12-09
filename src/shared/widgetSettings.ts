// 桌面小组件的尺寸档位：同一宽度，只变高度。高度是 DIP（CSS 像素），
// 主进程按显示器 scale 换算物理像素后原生 SetWindowPos；渲染层只负责填满窗口。
// 「自适应」不写死高度：窗口贴着内容走（渲染层量好内容高度报上来），最高到
// WIDGET_SIZE_HEIGHTS.auto；其余三档是固定高度，内容放不下时在卡片里滚动。
export const WIDGET_SIZE_ORDER = ['auto', 'compact', 'standard', 'spacious'] as const

export type WidgetSize = (typeof WIDGET_SIZE_ORDER)[number]

/** 固定高度的三档：底边拖拽松手后在它们之间吸附，等于从自适应改回固定高度。 */
export const WIDGET_FIXED_SIZE_ORDER = ['compact', 'standard', 'spacious'] as const

export const WIDGET_WIDTH = 360

/** 自适应档的这个数是上限，不是固定高度。 */
export const WIDGET_SIZE_HEIGHTS: Record<WidgetSize, number> = {
  auto: 640,
  compact: 300,
  standard: 460,
  spacious: 640
}

/** 窗口高度的下限：头部加一条任务也要放得下。 */
export const WIDGET_MIN_HEIGHT = 140

export function isWidgetSize(value: unknown): value is WidgetSize {
  return typeof value === 'string' && (WIDGET_SIZE_ORDER as readonly string[]).includes(value)
}
