import { create } from 'zustand'

// 列表多选（最小闭环）：只在当前视图内生效，切视图 / 切筛选由 TaskView 清空。
// 选中的是「当前视图活动任务」的 id；order 提供 Shift 范围选择所需的顺序。
type SelectionState = {
  active: boolean
  selectedIds: Set<string>
  anchorId: string | null
  order: string[]
  /** 当前视图活动任务顺序（TaskView 每次重算后写入）；顺带剔除已不存在的选中项。 */
  setOrder: (ids: string[]) => void
  /** Ctrl+点击：进入多选并选中该行（若已激活则切换）。 */
  toggle: (id: string) => void
  /** Shift+点击：从锚点到该行选一段；未激活时只选该行。 */
  selectRange: (id: string) => void
  selectAll: () => void
  clear: () => void
}

export const useSelectionStore = create<SelectionState>((set) => ({
  active: false,
  selectedIds: new Set(),
  anchorId: null,
  order: [],

  setOrder: (ids) =>
    set((state) => {
      const valid = new Set(ids)
      const next = new Set<string>()
      let dropped = false
      for (const id of state.selectedIds) {
        if (valid.has(id)) next.add(id)
        else dropped = true
      }
      if (!dropped) return { order: ids }
      return {
        order: ids,
        selectedIds: next,
        active: state.active && next.size > 0
      }
    }),

  toggle: (id) =>
    set((state) => {
      const next = new Set(state.selectedIds)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { active: true, selectedIds: next, anchorId: id }
    }),

  selectRange: (id) =>
    set((state) => {
      const to = state.order.indexOf(id)
      if (to < 0) return state
      const from = state.anchorId ? state.order.indexOf(state.anchorId) : -1
      if (from < 0) return { active: true, selectedIds: new Set([id]), anchorId: id }
      const [lo, hi] = from <= to ? [from, to] : [to, from]
      const next = new Set(state.selectedIds)
      for (let i = lo; i <= hi; i += 1) {
        const current = state.order[i]
        if (current) next.add(current)
      }
      return { active: true, selectedIds: next }
    }),

  selectAll: () =>
    set((state) => ({
      active: state.order.length > 0,
      selectedIds: new Set(state.order),
      anchorId: state.order[0] ?? null
    })),

  clear: () => set({ active: false, selectedIds: new Set(), anchorId: null })
}))
