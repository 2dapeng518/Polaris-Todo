import { create } from 'zustand'
import type { CalendarEvent, CalendarSource } from '@shared/types'

// 订阅日历的只读缓存：源配置 + 事件。主进程负责拉取/解析，渲染层只读；
// 打开日历时加载，窗口重新聚焦时轻量刷新（后台自动同步的结果靠这条路径可见）。
type CalendarEventsState = {
  sources: CalendarSource[]
  events: CalendarEvent[]
  loaded: boolean
  load: () => Promise<void>
}

export const useCalendarEventsStore = create<CalendarEventsState>((set) => ({
  sources: [],
  events: [],
  loaded: false,
  load: async () => {
    try {
      const [sources, events] = await Promise.all([
        window.polaris.calendar.listSources(),
        window.polaris.calendar.listEvents()
      ])
      set({ sources, events, loaded: true })
    } catch {
      // 拉取失败（IPC/DB）时保持旧缓存，日历其余部分照常工作。
      set({ loaded: true })
    }
  }
}))
