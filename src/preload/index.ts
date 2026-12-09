import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AddAttachmentDataInput,
  AppTheme,
  AutoBackupDeleteResult,
  AutoBackupCleanupResult,
  AutoBackupListResult,
  BackupInspectResult,
  BackupPickResult,
  BackupProgress,
  AutoBackupRunResult,
  AutoStartState,
  CalendarEvent,
  CalendarImportResult,
  CalendarSource,
  CreateCalendarSourceInput,
  CreateProjectInput,
  CreateSubtaskInput,
  CreateTagInput,
  CreateTaskInput,
  DataLocationState,
  ExportResult,
  GlobalHotkeyState,
  HotkeyProbe,
  McpState,
  ImportResult,
  OpenDataDirResult,
  PolarisApi,
  SettingsSection,
  UpdateCalendarSourceInput,
  UpdateProjectInput,
  UpdateState,
  UpdateSubtaskInput,
  UpdateTaskInput,
  WidgetFitEdge,
  WidgetState
} from '../shared/types'
import type { WidgetSize } from '../shared/widgetSettings'
import type { Locale } from '../shared/i18n'

const api: PolarisApi = {
  tasks: {
    list: () => ipcRenderer.invoke('tasks:list'),
    create: (input: CreateTaskInput) => ipcRenderer.invoke('tasks:create', input),
    update: (input: UpdateTaskInput) => ipcRenderer.invoke('tasks:update', input),
    toggle: (id: string, completed: boolean) => ipcRenderer.invoke('tasks:toggle', { id, completed }),
    remove: (id: string) => ipcRenderer.invoke('tasks:delete', { id }),
    restore: (id: string) => ipcRenderer.invoke('tasks:restore', { id }),
    listDeleted: () => ipcRenderer.invoke('tasks:list-deleted'),
    deleteForever: (id: string) => ipcRenderer.invoke('tasks:delete-forever', { id }),
    deleteMany: (ids: string[]) => ipcRenderer.invoke('tasks:delete-many', { ids }),
    restoreMany: (ids: string[]) => ipcRenderer.invoke('tasks:restore-many', { ids }),
    deleteForeverMany: (ids: string[]) => ipcRenderer.invoke('tasks:delete-forever-many', { ids }),
    emptyTrash: () => ipcRenderer.invoke('tasks:empty-trash')
  },
  projects: {
    list: () => ipcRenderer.invoke('projects:list'),
    create: (input: CreateProjectInput) => ipcRenderer.invoke('projects:create', input),
    update: (input: UpdateProjectInput) => ipcRenderer.invoke('projects:update', input),
    remove: (id: string) => ipcRenderer.invoke('projects:delete', { id })
  },
  subtasks: {
    list: (taskId: string) => ipcRenderer.invoke('subtasks:list', { taskId }),
    create: (input: CreateSubtaskInput) => ipcRenderer.invoke('subtasks:create', input),
    update: (input: UpdateSubtaskInput) => ipcRenderer.invoke('subtasks:update', input),
    remove: (id: string) => ipcRenderer.invoke('subtasks:remove', { id })
  },
  tags: {
    list: () => ipcRenderer.invoke('tags:list'),
    create: (input: CreateTagInput) => ipcRenderer.invoke('tags:create', input),
    remove: (id: string) => ipcRenderer.invoke('tags:remove', { id })
  },
  attachments: {
    list: (taskId: string) => ipcRenderer.invoke('attachments:list', { taskId }),
    pick: (taskId: string) => ipcRenderer.invoke('attachments:pick', { taskId }),
    addPaths: (taskId: string, paths: string[]) =>
      ipcRenderer.invoke('attachments:add-paths', { taskId, paths }),
    addData: (input: AddAttachmentDataInput) => ipcRenderer.invoke('attachments:add-data', input),
    remove: (id: string) => ipcRenderer.invoke('attachments:remove', { id }),
    open: (id: string) => ipcRenderer.invoke('attachments:open', { id }),
    // webUtils 只在 preload 可用：渲染层拿到的 File 对象在这里换成磁盘路径。
    // 虚拟文件（拖自浏览器）返回空串，由调用方改走字节通道。
    pathForFile: (file: unknown) => {
      try {
        return webUtils.getPathForFile(file as File)
      } catch {
        return ''
      }
    }
  },
  data: {
    getRevision: (): Promise<number> => ipcRenderer.invoke('data:revision'),
    export: (): Promise<ExportResult> => ipcRenderer.invoke('data:export'),
    pickBackup: (): Promise<BackupPickResult> => ipcRenderer.invoke('data:pick-backup'),
    importBackup: (path: string, options?: { includeSettings?: boolean }): Promise<ImportResult> =>
      ipcRenderer.invoke('data:import-backup', path, options?.includeSettings === true),
    exportCsv: (): Promise<ExportResult> => ipcRenderer.invoke('data:export-csv'),
    exportIcs: (): Promise<ExportResult> => ipcRenderer.invoke('data:export-ics')
  },
  backups: {
    list: (): Promise<AutoBackupListResult> => ipcRenderer.invoke('backups:list'),
    import: (name: string, options?: { includeSettings?: boolean }): Promise<ImportResult> =>
      ipcRenderer.invoke('backups:import', name, options?.includeSettings === true),
    inspect: (name: string): Promise<BackupInspectResult> => ipcRenderer.invoke('backups:inspect', name),
    cleanup: (): Promise<AutoBackupCleanupResult> => ipcRenderer.invoke('backups:cleanup'),
    onProgress: (listener: (progress: BackupProgress) => void): (() => void) => {
      const wrapped = (_event: unknown, progress: BackupProgress): void => listener(progress)
      ipcRenderer.on('backup:progress', wrapped)
      return () => ipcRenderer.removeListener('backup:progress', wrapped)
    },
    saveAs: (name: string): Promise<ExportResult> => ipcRenderer.invoke('backups:save-as', name),
    openDataDir: (): Promise<OpenDataDirResult> => ipcRenderer.invoke('backups:open-data-dir'),
    delete: (name: string): Promise<AutoBackupDeleteResult> => ipcRenderer.invoke('backups:delete', name),
    getInterval: (): Promise<number> => ipcRenderer.invoke('backups:get-interval'),
    setInterval: (hours: number): Promise<number> => ipcRenderer.invoke('backups:set-interval', hours),
    getQuota: (): Promise<number> => ipcRenderer.invoke('backups:get-quota'),
    setQuota: (bytes: number): Promise<number> => ipcRenderer.invoke('backups:set-quota', bytes),
    runNow: (): Promise<AutoBackupRunResult> => ipcRenderer.invoke('backups:run-now')
  },
  dataLocation: {
    getState: (): Promise<DataLocationState> => ipcRenderer.invoke('data-location:get'),
    set: (): Promise<DataLocationState> => ipcRenderer.invoke('data-location:set'),
    apply: (): Promise<DataLocationState> => ipcRenderer.invoke('data-location:apply'),
    reset: (): Promise<DataLocationState> => ipcRenderer.invoke('data-location:reset'),
    cancel: (): Promise<DataLocationState> => ipcRenderer.invoke('data-location:cancel')
  },
  calendar: {
    listSources: (): Promise<CalendarSource[]> => ipcRenderer.invoke('calendar:sources:list'),
    addSource: (input: CreateCalendarSourceInput): Promise<CalendarSource> =>
      ipcRenderer.invoke('calendar:sources:add', input),
    updateSource: (input: UpdateCalendarSourceInput): Promise<CalendarSource> =>
      ipcRenderer.invoke('calendar:sources:update', input),
    removeSource: (id: string): Promise<void> =>
      ipcRenderer.invoke('calendar:sources:remove', { id }),
    refreshSource: (id: string): Promise<CalendarSource> =>
      ipcRenderer.invoke('calendar:sources:refresh', { id }),
    refreshAll: (): Promise<CalendarSource[]> =>
      ipcRenderer.invoke('calendar:sources:refresh-all'),
    listEvents: (): Promise<CalendarEvent[]> => ipcRenderer.invoke('calendar:events:list'),
    importFile: (): Promise<CalendarImportResult> => ipcRenderer.invoke('calendar:import-file')
  },
  app: {
    getVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),
    setTheme: (theme: AppTheme) => ipcRenderer.invoke('app:set-theme', theme),
    getTheme: (): Promise<AppTheme> => ipcRenderer.invoke('app:get-theme'),
    getLocale: (): Promise<Locale> => ipcRenderer.invoke('app:get-locale'),
    setLocale: (locale: Locale): Promise<Locale> => ipcRenderer.invoke('app:set-locale', locale),
    openSettings: (section?: SettingsSection): Promise<void> =>
      ipcRenderer.invoke('app:open-settings', section),
    closeSettings: (): Promise<void> => ipcRenderer.invoke('app:close-settings'),
    getAutoStart: (): Promise<AutoStartState> => ipcRenderer.invoke('app:get-autostart'),
    setAutoStart: (enabled: boolean): Promise<AutoStartState> =>
      ipcRenderer.invoke('app:set-autostart', enabled),
    getCloseToTray: (): Promise<boolean> => ipcRenderer.invoke('app:get-close-to-tray'),
    setCloseToTray: (enabled: boolean): Promise<boolean> =>
      ipcRenderer.invoke('app:set-close-to-tray', enabled),
    getGlobalHotkey: (): Promise<GlobalHotkeyState> =>
      ipcRenderer.invoke('app:get-global-hotkey'),
    setGlobalHotkey: (enabled: boolean): Promise<GlobalHotkeyState> =>
      ipcRenderer.invoke('app:set-global-hotkey', enabled),
    setGlobalHotkeyAccelerator: (accelerator: string): Promise<GlobalHotkeyState> =>
      ipcRenderer.invoke('app:set-global-hotkey-accelerator', accelerator),
    probeGlobalHotkeys: (candidates: string[]): Promise<HotkeyProbe[]> =>
      ipcRenderer.invoke('app:probe-global-hotkeys', candidates),
    getShortcuts: (): Promise<Record<string, string>> => ipcRenderer.invoke('app:get-shortcuts'),
    setShortcut: (id: string, keys: string): Promise<Record<string, string>> =>
      ipcRenderer.invoke('app:set-shortcut', id, keys),
    getMcp: (): Promise<McpState> => ipcRenderer.invoke('app:get-mcp'),
    setMcp: (enabled: boolean): Promise<McpState> => ipcRenderer.invoke('app:set-mcp', enabled),
    getMcpToken: (): Promise<string> => ipcRenderer.invoke('app:mcp-token-get'),
    regenerateMcpToken: (): Promise<string> => ipcRenderer.invoke('app:mcp-token-regenerate'),
    openNoticesDir: (): Promise<OpenDataDirResult> => ipcRenderer.invoke('app:open-notices-dir'),
    getOnboarding: (): Promise<boolean> => ipcRenderer.invoke('app:get-onboarding'),
    completeOnboarding: (): Promise<void> => ipcRenderer.invoke('app:complete-onboarding'),
    openCalendarAt: (dateIso: string): Promise<void> =>
      ipcRenderer.invoke('app:open-calendar-at', dateIso),
    showMain: (): Promise<void> => ipcRenderer.invoke('app:show-main'),
    showQuickAdd: (): Promise<void> => ipcRenderer.invoke('app:show-quick-add')
  },
  widget: {
    getState: (): Promise<WidgetState> => ipcRenderer.invoke('widget:get-state'),
    setEnabled: (enabled: boolean): Promise<WidgetState> =>
      ipcRenderer.invoke('widget:set-enabled', enabled),
    toggle: (): Promise<WidgetState> => ipcRenderer.invoke('widget:toggle'),
    setSize: (size: WidgetSize): Promise<WidgetState> =>
      ipcRenderer.invoke('widget:set-size', size),
    fit: (height: number): Promise<WidgetFitEdge> => ipcRenderer.invoke('widget:fit', height),
    dragStart: (): void => {
      ipcRenderer.send('widget:drag-start')
    },
    dragEnd: (): void => {
      ipcRenderer.send('widget:drag-end')
    },
    resizeStart: (): void => {
      ipcRenderer.send('widget:resize-start')
    },
    resizeEnd: (): void => {
      ipcRenderer.send('widget:resize-end')
    },
    openTask: (id: string): Promise<void> => ipcRenderer.invoke('widget:open-task', id)
  },
  update: {
    getState: (): Promise<UpdateState> => ipcRenderer.invoke('update:get-state'),
    check: (): Promise<UpdateState> => ipcRenderer.invoke('update:check'),
    skip: (version: string): Promise<UpdateState> => ipcRenderer.invoke('update:skip', version),
    dismiss: (version: string): Promise<void> => ipcRenderer.invoke('update:dismiss', version),
    install: (): Promise<void> => ipcRenderer.invoke('update:install'),
    onState: (callback: (state: UpdateState) => void) => {
      // 只把状态快照交给渲染层，原始 IpcRendererEvent 不出 preload。
      const listener = (_event: Electron.IpcRendererEvent, state: UpdateState): void =>
        callback(state)
      ipcRenderer.on('update:state', listener)
      return () => ipcRenderer.removeListener('update:state', listener)
    }
  },
  reminder: {
    dismiss: () => ipcRenderer.invoke('reminder:dismiss')
  }
}

contextBridge.exposeInMainWorld('polaris', api)