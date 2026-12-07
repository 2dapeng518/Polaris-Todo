// 桌面小组件的尺寸档位：同一宽度，只变高度。高度是 DIP（CSS 像素），
// 主进程按显示器 scale 换算物理像素后原生 SetWindowPos；渲染层只负责填满窗口。
export const WIDGET_SIZE_ORDER = ['compact', 'standard', 'spacious'] as const

export type WidgetSize = (typeof WIDGET_SIZE_ORDER)[number]

export const WIDGET_WIDTH = 360

export const WIDGET_SIZE_HEIGHTS: Record<WidgetSize, number> = {
  compact: 300,
  standard: 460,
  spacious: 640
}

export function isWidgetSize(value: unknown): value is WidgetSize {
  return typeof value === 'string' && (WIDGET_SIZE_ORDER as readonly string[]).includes(value)
}