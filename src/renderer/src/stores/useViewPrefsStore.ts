import { create } from 'zustand'

// 任务视图的排序与显示偏好：纯视图偏好，住 localStorage，不进 meta 表。
// 排序只作用于未完成区；已完成区始终按完成时间倒序，不受这里影响。

const STORAGE_KEY = 'polaris-view-prefs'

export type TaskSortKey = 'due' | 'priority' | 'created' | 'title'

export const TASK_SORT_KEYS: TaskSortKey[] = ['due', 'priority', 'created', 'title']

type ViewPrefs = {
  sortKey: TaskSortKey
  showCompleted: boolean
  showNoDue: boolean
}

const DEFAULTS: ViewPrefs = { sortKey: 'due', showCompleted: true, showNoDue: true }

function readStored(): ViewPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<ViewPrefs>
    return {
      sortKey: TASK_SORT_KEYS.includes(raw.sortKey as TaskSortKey)
        ? (raw.sortKey as TaskSortKey)
        : DEFAULTS.sortKey,
      showCompleted: raw.showCompleted !== false,
      showNoDue: raw.showNoDue !== false
    }
  } catch {
    return DEFAULTS
  }
}

function persist(prefs: ViewPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // 存储不可用时仅本次会话生效。
  }
}

type ViewPrefsState = ViewPrefs & {
  setSortKey: (key: TaskSortKey) => void
  setShowCompleted: (value: boolean) => void
  setShowNoDue: (value: boolean) => void
}

export const useViewPrefsStore = create<ViewPrefsState>((set, get) => ({
  ...readStored(),

  setSortKey: (sortKey) => {
    persist({ ...get(), sortKey })
    set({ sortKey })
  },

  setShowCompleted: (showCompleted) => {
    persist({ ...get(), showCompleted })
    set({ showCompleted })
  },

  setShowNoDue: (showNoDue) => {
    persist({ ...get(), showNoDue })
    set({ showNoDue })
  }
}))