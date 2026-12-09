import type { SettingsSection } from './settings'
import type { RecurrenceAnchor } from './recurrence'

export type { SettingsSection }

export type Task = {
  id: string
  title: string
  notes: string
  completed: boolean
  /** When the task was finished. Null while active, and null for rows completed
   *  before migration 4 — the instant was never recorded. Set by the DB, never
   *  supplied by the renderer. */
  completedAt: string | null
  dueAt: string | null
  /** 计划开始时刻（ISO UTC，本地墙钟语义与 dueAt 一致）。null = 未设置。
   *  与 dueAt（截止/分组锚点）正交：日历月格仍按 dueAt 分组，时间轴视图
   *  与时间段展示用 startAt/endAt。 */
  startAt: string | null
  /** 计划结束时刻（ISO UTC）。UI 保证 >= startAt；省略 = 只记开始。 */
  endAt: string | null
  /** 全天事件：有起止日期但展示与时间轴排版忽略钟点（时间字段原样保留，
   *  取消全天后恢复显示）。 */
  allDay: boolean
  remindAt: string | null
  remindedAt: string | null
  recurrenceRule: string | null
  /** 重复推进的锚点：'due'（默认，按到期日）或 'completion'（按完成日，
   *  完成时以完成时刻为序列锚点重新起算）。无重复规则时字段无意义。 */
  recurrenceAnchor: RecurrenceAnchor
  projectId: string | null
  priority: number
  createdAt: string
  updatedAt: string
  /** When the task was soft-deleted into the trash. Null while the task is
   *  live. Set by the DB on delete and cleared on restore, never supplied by
   *  the renderer. */
  deletedAt: string | null
  /** Derived checklist progress, computed by the DB on every read. Never part
   *  of CreateTaskInput/UpdateTaskInput and never stored on the task row. */
  subtaskTotal: number
  subtaskDone: number
  /** Number of attachments, derived by the DB on every read (the attachment
   *  rows live in their own table). Never written through task APIs. */
  attachmentCount: number
  /** Associated tags, derived by the DB on every read (ordered by name).
   *  UpdateTaskInput.tagIds is the only write path; never stored on the task
   *  row itself. */
  tags: Tag[]
}

/** 任务附件：文件落在数据目录的 attachments/<taskId>/ 下，库里只存元数据。
 *  附件不随 CSV/ICS 导出，也不进 JSON 备份（二进制体积与备份保留策略冲突）。 */
export type Attachment = {
  id: string
  taskId: string
  /** 用户原始文件名（已清洗路径与非法字符），展示与另存用。 */
  fileName: string
  mimeType: string
  size: number
  createdAt: string
  /** 自定义协议地址（polaris-attachment://<id>），图片直接作 <img src>。 */
  url: string
}

/** 添加附件被拒的原因；文案映射在渲染层，主进程只回原因码。 */
export type AttachmentRejectReason =
  | 'too-large'
  | 'limit'
  | 'empty'
  | 'read-failed'
  | 'write-failed'

export type AttachmentRejection = {
  fileName: string
  reason: AttachmentRejectReason
}

/** 批量添加的结果：部分成功是常态（一次拖 30 个文件，前 20 个进、其余按上限拒）。 */
export type AttachmentAddResult = {
  added: Attachment[]
  rejected: AttachmentRejection[]
}

export type AddAttachmentDataInput = {
  taskId: string
  fileName: string
  /** 剪贴板/拖放的浏览器侧 mime；空串时主进程按扩展名兜底推断。 */
  mimeType: string
  data: ArrayBuffer
}

/** A global label. Tags have no colour, due date or hierarchy — they are an
 *  organisation axis orthogonal to projects, so a task can carry several. */
export type Tag = {
  id: string
  name: string
  createdAt: string
}

export type CreateTagInput = {
  name: string
}

/** A lightweight checklist item. Subtasks carry no due date, reminder,
 *  recurrence, project or priority — they belong to exactly one task. */
export type Subtask = {
  id: string
  taskId: string
  title: string
  completed: boolean
  sortOrder: number
  createdAt: string
}

export type CreateSubtaskInput = {
  taskId: string
  title: string
}

export type UpdateSubtaskInput = {
  id: string
  title?: string
  completed?: boolean
}

export type Project = {
  id: string
  name: string
  color: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export type CreateTaskInput = {
  title: string
  dueAt?: string | null
  /** 计划时间段：开始 / 结束（>= startAt）与全天标记，见 Task 注释。 */
  startAt?: string | null
  endAt?: string | null
  allDay?: boolean
  remindAt?: string | null
  recurrenceRule?: string | null
  recurrenceAnchor?: RecurrenceAnchor
  projectId?: string | null
  priority?: number
}

export type UpdateTaskInput = {
  id: string
  title?: string
  notes?: string
  completed?: boolean
  dueAt?: string | null
  startAt?: string | null
  endAt?: string | null
  allDay?: boolean
  remindAt?: string | null
  recurrenceRule?: string | null
  recurrenceAnchor?: RecurrenceAnchor
  projectId?: string | null
  priority?: number
  /** Replacement semantics: the full desired tag set. Omitted leaves the
   *  associations untouched; an empty array clears them. Unknown ids are
   *  dropped rather than rejected so a stale renderer cannot fail a save. */
  tagIds?: string[]
}

/** tasks:update 的返回形状：更新后的任务 + 完成重复任务时 DB 权威生成的
 *  下一次实例（完整 Task 行，含派生计数与标签）；未生成时为 null。
 *  渲染层据此乐观插入 spawned，不再靠「同标题+同规则」启发式猜任务。 */
export type UpdateTaskResult = {
  task: Task
  spawned: Task | null
}

export type CreateProjectInput = {
  name: string
  color: string
}

export type UpdateProjectInput = {
  id: string
  name?: string
  color?: string
}

/** 日历订阅源：'url' 才联网（拉取时只访问这个地址）；'file' 读本地 .ics。 */
export type CalendarSourceKind = 'url' | 'file'

export type CalendarSource = {
  id: string
  name: string
  /** 订阅地址（kind='url'）；webcal:// 在拉取前归一化为 https://。 */
  url: string | null
  /** 本地 .ics 的绝对路径（kind='file'）。 */
  filePath: string | null
  kind: CalendarSourceKind
  color: string
  enabled: boolean
  /** 自动刷新周期（小时）；0 = 只手动刷新。 */
  refreshHours: number
  lastCheckedAt: string | null
  /** 上次拉取失败的原因；成功时清空。仅展示，不进备份。 */
  lastError: string | null
  createdAt: string
  updatedAt: string
}

/** 订阅源里的只读事件缓存：由主进程解析后整源替换，渲染层只读。 */
export type CalendarEvent = {
  id: string
  sourceId: string
  uid: string
  summary: string
  description: string | null
  location: string | null
  startAt: string | null
  endAt: string | null
  allDay: boolean
  rrule: string | null
  updatedAt: string
}

export type CreateCalendarSourceInput = {
  name: string
  kind: CalendarSourceKind
  url?: string | null
  filePath?: string | null
  color: string
  refreshHours: number
}

export type UpdateCalendarSourceInput = {
  id: string
  name?: string
  color?: string
  enabled?: boolean
  refreshHours?: number
}

/** 本地文件导入结果：source 为 null 表示用户取消了文件选择。 */
export type CalendarImportResult = {
  source: CalendarSource | null
  imported: number
  skipped: number
  warnings: string[]
}

/** Backup rows carry no derived counts or tags: both are recomputed from the
 *  subtasks, attachments and task_tags tables after an import, and an old
 *  backup has no such field at all. */
export type BackupTask = Omit<Task, 'subtaskTotal' | 'subtaskDone' | 'attachmentCount' | 'tags'>

/** Attachment metadata carried by schema 5 backups. Bytes live beside the
 *  manifest (ZIP entry / automatic-backup bundle), never inline in JSON. */
export type BackupAttachment = {
  id: string
  taskId: string
  fileName: string
  mimeType: string
  size: number
  storedName: string
  createdAt: string
}

/** 备份里的订阅源配置：运行态（上次同步/错误/etag）不带走，事件缓存也不进
 *  备份——导入后等下一次刷新即可重建。 */
export type BackupCalendarSource = Omit<CalendarSource, 'lastCheckedAt' | 'lastError'>

/** v8 起备份带应用设置（白名单，见 BackupSettings）；导入时由用户选择是否恢复。
 *  纯视图偏好（排序、日历模式等）住在渲染层 localStorage，不在这里。 */
export type BackupSettings = {
  theme?: AppTheme
  locale?: Locale
  /** 应用内快捷键的覆盖表（只含改过的项），键是注册表里的动作 id。 */
  shortcuts?: Record<string, string>
  closeToTray?: boolean
  globalHotkey?: { enabled: boolean; accelerator?: string }
  autoBackupIntervalHours?: number
  autoBackupQuotaBytes?: number
  widget?: { enabled: boolean; size?: WidgetSize }
}

/** schemaVersion 4 added the task time window (startAt/endAt/allDay). Imports
 *  still accept versions 1–3, where those fields are absent and mean "unset".
 *  schemaVersion 5 adds attachment metadata; the files travel beside it.
 *  schemaVersion 6 adds the recurrence anchor (due | completion).
 *  schemaVersion 7 adds calendar subscription configs (events re-fetch on sync).
 *  schemaVersion 8 adds app settings (restored only when the user opts in). */
export type BackupData = {
  schemaVersion: 8
  app: 'polaris'
  exportedAt: string
  projects: Project[]
  tasks: BackupTask[]
  tags: Tag[]
  taskTags: TaskTag[]
  subtasks: Subtask[]
  attachments: BackupAttachment[]
  /** v7 起带订阅源配置；旧备份没有这个字段，缺省即「没有订阅」。 */
  calendarSources: BackupCalendarSource[]
  /** v8 起带应用设置；旧备份没有这个字段。 */
  settings?: BackupSettings
}

/** 备份内容预览：只读清单（不解压附件），供导入前确认与备份列表展示。 */
export type BackupSummary = {
  schemaVersion: number
  /** 清单里的导出时刻；旧备份缺字段时为 null。 */
  exportedAt: string | null
  taskCount: number
  projectCount: number
  attachmentCount: number
  hasSettings: boolean
}

/** One row of the task_tags join table. */
export type TaskTag = {
  taskId: string
  tagId: string
}

export type ExportResult = { saved: boolean; path?: string; error?: string }

export type ImportResult = {
  ok: boolean
  canceled?: boolean
  projectsImported?: number
  projectsSkipped?: number
  tasksImported?: number
  tasksSkipped?: number
  subtasksImported?: number
  subtasksSkipped?: number
  tagsImported?: number
  tagsSkipped?: number
  taskTagsImported?: number
  taskTagsSkipped?: number
  attachmentsImported?: number
  attachmentsSkipped?: number
  attachmentsMissing?: number
  /** 导入时勾选了「同时恢复应用设置」且备份里带有设置：返回经主进程校验的
   *  设置，由发起导入的渲染层逐项套用（设置窗口拥有全局设置）。 */
  settings?: BackupSettings
  error?: string
}

/** 导入 / 导出的进度：done 与 total 按条目或字节计，由 phase 说明；
 *  结束时一定有一次 done === total。 */
export type BackupProgress = {
  phase: 'export' | 'import'
  done: number
  total: number
}

/** data:pick-backup（选择备份文件）的返回：取消时 canceled 为 true；选中后
 *  先读清单给出预览，读不了的文件带 error（已翻译）。 */
export type BackupPickResult =
  | { canceled: true }
  | { canceled: false; path: string; summary?: BackupSummary; error?: string }

/** backups:inspect 的返回：失败时 summary 缺席，error 为已翻译的原因。 */
export type BackupInspectResult = {
  ok: boolean
  summary?: BackupSummary
  error?: string
}

/** backups:cleanup 的返回：deleted 为 0 表示没有可清理的（或配额不限）。 */
export type AutoBackupCleanupResult = {
  ok: boolean
  deleted: number
  freedBytes: number
  error?: string
}

/** 自动备份最近一次失败的记录（成功写入后清除），随 backups:list 返回。 */
export type AutoBackupFailure = {
  message: string
  /** ISO UTC 时刻。 */
  at: string
}

/** 自动备份列表的一行：只有文件元数据，主进程不解析 JSON——
 *  打开设置页时列备份必须是廉价操作，几十份文件也不读盘内容。 */
export type AutoBackupItem = {
  name: string
  mtimeMs: number
  sizeBytes: number
}

/** backups:list 的返回形状：失败时 items 缺席，错误原文进 error。
 *  lastFailure 是自动备份最近一次失败的记录，没有失败过时为 null。 */
export type AutoBackupListResult = {
  ok: boolean
  items?: AutoBackupItem[]
  lastFailure?: AutoBackupFailure | null
  error?: string
}

/** backups:open-data-dir / app:open-notices-dir 的返回形状：openPath 失败时
 *  带系统错误原文；harness 构建恒为 { opened: false }（编译期门控，
 *  绝不真开资源管理器）。 */
export type OpenDataDirResult = {
  opened: boolean
  error?: string
}

/** backups:delete 的返回形状：deleted 为 false 时 error 带失败原因原文。 */
export type AutoBackupDeleteResult = {
  deleted: boolean
  error?: string
}

/** backups:run-now（立即备份）的返回形状：quota = 已达空间配额、这一份没有写；
 *  error = 写入失败，带原因原文。成功时带回新备份的文件名与字节数。 */
export type AutoBackupRunResult =
  | { ok: true; name: string; sizeBytes: number }
  | { ok: false; reason: 'quota' | 'error'; error?: string }

export type AppView = 'today' | 'upcoming' | 'calendar' | 'all' | 'completed' | 'stats' | 'matrix' | 'trash'

import type { AppTheme } from './themes'
import type { Locale } from './i18n'
import type { WidgetSize } from './widgetSettings'

export type { AppTheme }

export type AutoStartState = {
  enabled: boolean
  supported: boolean
  error?: string
}

/** 桌面小组件的运行态：enabled 是用户意愿（meta），其余是主进程当前事实。 */
export type WidgetState = {
  enabled: boolean
  visible: boolean
  /** 已成功挂到桌面层（Progman 子窗口）。 */
  attached: boolean
  /** 桌面层不可用时的降级浮窗；此时窗口置顶，可能遮挡其他程序。 */
  fallback: boolean
  /** 当前尺寸档位；固定档的高度跟档位走，「自适应」贴着内容走，宽度固定 360 DIP。 */
  size: WidgetSize
}

/** 自适应档的窗口往哪边长：默认底边不动往上长；上方放不下时改成顶边不动往下长。 */
export type WidgetFitEdge = 'bottom' | 'top'

/** 全局热键的期望状态与实际注册状态分开：组合键被别的程序占用时，
 *  enabled 仍是用户的选择（开），registered 才是这次注册的结果。 */
export type GlobalHotkeyState = {
  enabled: boolean
  registered: boolean
  accelerator: string
  error?: string
}

/** 候选快捷键的实时可用性（设置对话框的推荐组合）。 */
export type HotkeyProbe = {
  accelerator: string
  /** false = 已被其他程序占用（当前组合恒为 true：改回自己是 no-op）。 */
  free: boolean
}

export type McpState = {
  enabled: boolean
  running: boolean
  endpoint: string
  error?: string
}

/** 数据存放位置状态。path 是本次会话 initDatabase 实际打开的目录；
 *  pendingRestart 表示已切换（指针已写/已删），重启后 path 才变成新值。 */
export type DataLocationState = {
  path: string
  /** 默认目录（userData），恢复默认的目标与「默认位置」文案的数据源。 */
  defaultPath: string
  isCustom: boolean
  pendingRestart: boolean
  /** 已选择待确认的目录：渲染层据此弹知情确认框（复制/采用），取消即清除。 */
  offered?: string
  /** offered 目录已含 polaris.db：采用（重装恢复）而非复制当前数据。 */
  offeredAdopt?: boolean
  /** 启动回退原因或上次操作失败文案。 */
  error?: string
}

/** 在线更新状态机。unsupported = 开发/未打包环境没有更新通道；
 *  available → downloading → downloaded 由 electron-updater 事件驱动，
 *  渲染层只消费快照，不自己推算进度。 */
export type UpdateStatus =
  | 'idle'
  | 'unsupported'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'error'

export type UpdateState = {
  status: UpdateStatus
  currentVersion: string
  /** 检查到的新版本号；没查到或还没查时为 null。 */
  latestVersion: string | null
  /** 下载进度 0-100，仅 downloading 期间有意义，其余为 null。 */
  percent: number | null
  /** 已下载字节数；electron-updater 的 download-progress 透传，其余状态为 null。 */
  transferred: number | null
  /** 本次下载的总字节数；未知时为 null，UI 降级为只显示 percent。 */
  total: number | null
  /** 主进程做过指数平滑的瞬时速度（字节/秒）；无有效样本时为 null。 */
  bytesPerSecond: number | null
  /** 更新说明（来自 GitHub Release 正文），无则 null。 */
  releaseNotes: string | null
  /** 用户点过「跳过此版本」的版本号；自动检查命中它时保持安静。 */
  skippedVersion: string | null
  /** 本次运行里点过「稍后」的版本号（主进程按会话记账，跨窗口一致；手动检查清空）。
   *  harness 的合成快照可以不带这个字段，渲染层按「没有跨窗口信息」处理。 */
  dismissedVersion?: string | null
  error: string | null
}

export type PolarisApi = {
  tasks: {
    list: () => Promise<Task[]>
    create: (input: CreateTaskInput) => Promise<Task>
    /** 返回更新后的任务与权威 spawned（完成重复任务时 DB 生成的下一次实例）。 */
    update: (input: UpdateTaskInput) => Promise<UpdateTaskResult>
    toggle: (id: string, completed: boolean) => Promise<Task>
    remove: (id: string) => Promise<void>
    restore: (id: string) => Promise<Task>
    listDeleted: () => Promise<Task[]>
    deleteForever: (id: string) => Promise<void>
    /** 多选批量软删（一个事务，进回收站）；撤销整批走 restoreMany。 */
    deleteMany: (ids: string[]) => Promise<void>
    restoreMany: (ids: string[]) => Promise<Task[]>
    /** 回收站多选彻底删除；返回实际删掉的 id（附件目录随之清理）。 */
    deleteForeverMany: (ids: string[]) => Promise<string[]>
    emptyTrash: () => Promise<void>
  }
  projects: {
    list: () => Promise<Project[]>
    create: (input: CreateProjectInput) => Promise<Project>
    update: (input: UpdateProjectInput) => Promise<Project>
    remove: (id: string) => Promise<void>
  }
  subtasks: {
    list: (taskId: string) => Promise<Subtask[]>
    create: (input: CreateSubtaskInput) => Promise<Subtask>
    update: (input: UpdateSubtaskInput) => Promise<Subtask>
    remove: (id: string) => Promise<void>
  }
  tags: {
    list: () => Promise<Tag[]>
    create: (input: CreateTagInput) => Promise<Tag>
    remove: (id: string) => Promise<void>
  }
  attachments: {
    /** 单任务附件列表（按创建时间升序）。 */
    list: (taskId: string) => Promise<Attachment[]>
    /** 原生多选文件对话框；取消返回空 added。 */
    pick: (taskId: string) => Promise<AttachmentAddResult>
    /** 拖放入口：绝对路径由 preload 的 webUtils.getPathForFile 取到。 */
    addPaths: (taskId: string, paths: string[]) => Promise<AttachmentAddResult>
    /** 粘贴/无路径拖放入口：浏览器侧 File 的字节直接传给主进程落盘。 */
    addData: (input: AddAttachmentDataInput) => Promise<AttachmentAddResult>
    /** 删除附件行与磁盘文件；任务未硬删时附件目录随之为空。 */
    remove: (id: string) => Promise<void>
    /** 用系统默认程序打开附件，返回空串表示成功（shell.openPath 语义）。 */
    open: (id: string) => Promise<string>
    /** 拖放时取本地绝对路径（Electron webUtils，只存在于 preload）；虚拟文件
     *  （浏览器拖来的 blob）返回空串，调用方回退到 addData 的字节通道。 */
    pathForFile: (file: unknown) => string
  }
  data: {
    /** 当前写修订号（迁移 7 触发器维护，单调递增）。focus 门控的廉价探针：
     *  与上次同步盖章不同才全量重拉，无变化时省掉整表 IPC。 */
    getRevision: () => Promise<number>
    export: () => Promise<ExportResult>
    /** 选择备份文件：原生打开对话框后只读清单给出预览，取消时不导入。
     *  以前的「选完即导入」拆成两步，用户先看清里面有什么再决定。 */
    pickBackup: () => Promise<BackupPickResult>
    /** 导入选好的备份文件（只新增、不覆盖）。includeSettings 为真且备份带有
     *  应用设置时，返回值里带 settings，由调用方逐项套用。 */
    importBackup: (path: string, options?: { includeSettings?: boolean }) => Promise<ImportResult>
    exportCsv: () => Promise<ExportResult>
    /** 导出 RFC 5545 日历（.ics）：有日期的活任务 → VEVENT（全量单向出口）。 */
    exportIcs: () => Promise<ExportResult>
  }
  backups: {
    /** 列出 userData/backups 下的自动备份（新→旧），只读元数据不解析内容。 */
    list: () => Promise<AutoBackupListResult>
    /** 按文件名导入一份自动备份：与 data.importBackup 完全同语义（按 ID 合并，
     *  已存在的行跳过，绝不覆盖当前数据）。非法文件名在主进程直接拒绝。 */
    import: (name: string, options?: { includeSettings?: boolean }) => Promise<ImportResult>
    /** 只读一份备份的清单，给出任务数 / 附件数等预览，不解压附件。 */
    inspect: (name: string) => Promise<BackupInspectResult>
    /** 一键清理：从最旧的一份开始删，直到用量降到配额的八成以内；
     *  最新的一份永远保留。 */
    cleanup: () => Promise<AutoBackupCleanupResult>
    /** 订阅导入 / 导出进度；返回取消订阅的函数。 */
    onProgress: (listener: (progress: BackupProgress) => void) => () => void
    /** 把一份自动备份另存到用户选择的位置；取消时 saved 为 false。 */
    saveAs: (name: string) => Promise<ExportResult>
    /** 用系统文件管理器打开 userData 目录；harness 构建下恒为未打开。 */
    openDataDir: () => Promise<OpenDataDirResult>
    /** 删除一份自动备份：只接受自动备份文件名（门禁同 list），手改/导出
     *  的其他文件不会被此通道碰到。 */
    delete: (name: string) => Promise<AutoBackupDeleteResult>
    /** 当前自动备份周期（小时；0 = 关闭自动备份）。 */
    getInterval: () => Promise<number>
    /** 设置自动备份周期（只接受预设档位），返回落库后的生效值。 */
    setInterval: (hours: number) => Promise<number>
    /** 自动备份空间软配额（字节；0 = 不限）。 */
    getQuota: () => Promise<number>
    /** 设置自动备份空间软配额（字节；0 = 不限），返回落库后的生效值。 */
    setQuota: (bytes: number) => Promise<number>
    /** 立即写一份完整备份到自动备份目录：不看周期（关着也能手动留一份），
     *  但与自动备份同受空间配额约束；保留份数规则相同。 */
    runNow: () => Promise<AutoBackupRunResult>
  }
  dataLocation: {
    /** 只读快照：当前数据目录 / 默认目录 / 待确认 offer / 启动回退错误。 */
    getState: () => Promise<DataLocationState>
    /** 选择数据存放位置：原生目录对话框（参数不暴露，取消即保持原样）。
     *  返回的 offered 供渲染层确认，取消调 cancel 清空。 */
    set: () => Promise<DataLocationState>
    /** 应用已确认的位置：目标有库则采用、无库则复制当前数据过去，
     *  写指针后自动重启生效。无 offer 时原样返回。 */
    apply: () => Promise<DataLocationState>
    /** 恢复默认位置：当前数据复制回默认目录（旧默认库先备份让位），
     *  删指针后重启。已在默认位置时原样返回。 */
    reset: () => Promise<DataLocationState>
    /** 清空待确认 offer（确认框取消时调用），主进程不残留状态。 */
    cancel: () => Promise<DataLocationState>
  }
  app: {
    getVersion: () => Promise<string>
    setTheme: (theme: AppTheme) => Promise<void>
    /** 读取 meta 里的权威主题：重装后 localStorage 为空，渲染层据此回填。 */
    getTheme: () => Promise<AppTheme>
    getLocale: () => Promise<Locale>
    /** 只有主窗口与设置窗口的调用会生效（提醒窗口回传的同步值不回写）；
     *  返回主进程最终采用的语言。 */
    setLocale: (locale: Locale) => Promise<Locale>
    /** 打开设置窗口并定位到指定分类（缺省第一页）；已开着就唤到前台切页。 */
    openSettings: (section?: SettingsSection) => Promise<void>
    /** 关闭设置窗口（侧栏没有它，设置窗口自己的 Esc / harness 用）。 */
    closeSettings: () => Promise<void>
    getAutoStart: () => Promise<AutoStartState>
    setAutoStart: (enabled: boolean) => Promise<AutoStartState>
    getCloseToTray: () => Promise<boolean>
    setCloseToTray: (enabled: boolean) => Promise<boolean>
    getGlobalHotkey: () => Promise<GlobalHotkeyState>
    setGlobalHotkey: (enabled: boolean) => Promise<GlobalHotkeyState>
    /** 自定义全局快捷键（形状校验在主进程；开启态注册失败会回滚旧组合）。 */
    setGlobalHotkeyAccelerator: (accelerator: string) => Promise<GlobalHotkeyState>
    /** 探测一组候选组合当前是否空闲（供推荐组合；探完不留注册痕迹）。 */
    probeGlobalHotkeys: (candidates: string[]) => Promise<HotkeyProbe[]>
    /** 应用内快捷键自定义覆盖表（只含改过的 id→keys；缺省走注册表默认）。 */
    getShortcuts: () => Promise<Record<string, string>>
    /** 改一个应用内快捷键（形状校验 + 归一化在主进程；等于默认即清除覆盖）。 */
    setShortcut: (id: string, keys: string) => Promise<Record<string, string>>
    getMcp: () => Promise<McpState>
    setMcp: (enabled: boolean) => Promise<McpState>
    /** 读取 MCP bearer token（尚未生成时立即生成并持久化）。 */
    getMcpToken: () => Promise<string>
    /** 重新生成 MCP token：旧 token 立即作废，已配置客户端需更新。 */
    regenerateMcpToken: () => Promise<string>
    /** 用系统文件管理器打开安装目录的 resources/licenses/（第三方许可原文）。 */
    openNoticesDir: () => Promise<OpenDataDirResult>
    /** 首次运行欢迎页是否已完成（老库/已完成 = true；新装未看 = false）。 */
    getOnboarding: () => Promise<boolean>
    /** 标记欢迎页完成；开始使用与跳过都写，之后不再弹。 */
    completeOnboarding: () => Promise<void>
    /** 打开主窗口日历并定位到指定日期所在月（设置页订阅源「在日历中查看」）。 */
    openCalendarAt: (dateIso: string) => Promise<void>
    /** 只唤起主窗口（桌面小组件的「打开 Polaris」）。 */
    showMain: () => Promise<void>
    /** 叫出主窗口并聚焦快速添加输入框（小组件的「添加任务」）。 */
    showQuickAdd: () => Promise<void>
  }
  widget: {
    /** 读运行态：用户开关 + 窗口是否可见 / 已贴桌面 / 已降级浮窗 / 尺寸档。 */
    getState: () => Promise<WidgetState>
    /** 启用即建窗贴桌面，关闭即销毁；状态写 meta（不进备份）。 */
    setEnabled: (enabled: boolean) => Promise<WidgetState>
    toggle: () => Promise<WidgetState>
    /** 切换尺寸档位；已建窗时原生改窗口高度，位置尽量保持底边不动。 */
    setSize: (size: WidgetSize) => Promise<WidgetState>
    /** 自适应档：把量到的内容高度（含 8px 透明余量）报给主进程，窗口贴着它改高度。
     *  回执是这次实际固定的那条边，渲染层据此决定内容在窗口里靠哪边对齐。 */
    fit: (height: number) => Promise<WidgetFitEdge>
    /** 拖动由主进程接管：渲染层只报按下/松开，位置轮询在主进程。 */
    dragStart: () => void
    dragEnd: () => void
    /** 底边拖拽改高度：主进程轮询光标，松手吸附到最近档位。 */
    resizeStart: () => void
    resizeEnd: () => void
    /** 点任务行：唤起主窗并定位到该任务。 */
    openTask: (id: string) => Promise<void>
  }
  calendar: {
    listSources: () => Promise<CalendarSource[]>
    addSource: (input: CreateCalendarSourceInput) => Promise<CalendarSource>
    updateSource: (input: UpdateCalendarSourceInput) => Promise<CalendarSource>
    removeSource: (id: string) => Promise<void>
    /** 立即刷新一个源（URL 拉取或重读本地文件）；失败原因写在返回值的 lastError。 */
    refreshSource: (id: string) => Promise<CalendarSource>
    refreshAll: () => Promise<CalendarSource[]>
    listEvents: () => Promise<CalendarEvent[]>
    /** 原生选 .ics 文件导入；取消时 source 为 null。 */
    importFile: () => Promise<CalendarImportResult>
  }
  update: {
    getState: () => Promise<UpdateState>    /** 手动检查：忽略「跳过此版本」，用户主动问就要给答案。 */
    check: () => Promise<UpdateState>
    /** 跳过指定版本（渲染层正在展示的那个）；自动检查不再为它弹窗。 */
    skip: (version: string) => Promise<UpdateState>
    /** 「稍后」记到主进程的会话账上：设置窗口与主窗口的弹窗副本一起安静。 */
    dismiss: (version: string) => Promise<void>
    /** 退出并安装已下载好的更新（quitAndInstall）。 */
    install: () => Promise<void>
    /** 订阅主进程推送的状态快照，返回取消订阅函数。 */
    onState: (callback: (state: UpdateState) => void) => () => void
  }
  reminder: {
    dismiss: () => Promise<void>
  }
}