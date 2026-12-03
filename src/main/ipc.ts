import { BrowserWindow, ipcMain } from 'electron'
import { z } from 'zod'
import { isValidRecurrenceRule } from '../shared/recurrence'
import {
  addAttachmentData,
  addAttachmentPaths,
  listAttachments,
  openAttachment,
  pickAttachments,
  removeAttachment,
  removeTaskAttachmentDirs
} from './attachments'
import {
  createCalendarSource,
  createProject,
  createSubtask,
  createTag,
  createTask,
  deleteCalendarSource,
  deleteProject,
  deleteSubtask,
  deleteTag,
  deleteTask,
  deleteTaskForever,
  deleteTasks,
  deleteTasksForever,
  emptyTrash,
  listCalendarEvents,
  listCalendarSources,
  listDeletedTasks,
  listProjects,
  listSubtasks,
  listTags,
  listTasks,
  purgeExpiredDeleted,
  restoreTask,
  restoreTasks,
  toggleTask,
  updateCalendarSource,
  updateProject,
  updateSubtask,
  updateTask
} from './db'
import {
  importCalendarFile,
  refreshAllCalendarSources,
  refreshCalendarSource
} from './calendarSources'
import { rescheduleReminderScheduler } from './reminders'

const dateTimeSchema = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), '日期无效')

const recurrenceRuleSchema = z
  .string()
  .max(500)
  .refine((value) => isValidRecurrenceRule(value), '重复规则无效')

// 重复推进锚点：due 按到期日（默认），completion 按完成日。
const recurrenceAnchorSchema = z.enum(['due', 'completion'])

const createTaskSchema = z.object({
  title: z.string().min(1).max(500),
  dueAt: dateTimeSchema.nullable().optional(),
  startAt: dateTimeSchema.nullable().optional(),
  endAt: dateTimeSchema.nullable().optional(),
  allDay: z.boolean().optional(),
  remindAt: dateTimeSchema.nullable().optional(),
  recurrenceRule: recurrenceRuleSchema.nullable().optional(),
  recurrenceAnchor: recurrenceAnchorSchema.optional(),
  projectId: z.string().nullable().optional(),
  priority: z.number().int().min(0).max(3).optional()
})

const updateTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(500).optional(),
  notes: z.string().max(20000).optional(),
  completed: z.boolean().optional(),
  dueAt: dateTimeSchema.nullable().optional(),
  startAt: dateTimeSchema.nullable().optional(),
  endAt: dateTimeSchema.nullable().optional(),
  allDay: z.boolean().optional(),
  remindAt: dateTimeSchema.nullable().optional(),
  recurrenceRule: recurrenceRuleSchema.nullable().optional(),
  recurrenceAnchor: recurrenceAnchorSchema.optional(),
  projectId: z.string().nullable().optional(),
  priority: z.number().int().min(0).max(3).optional(),
  tagIds: z.array(z.string().min(1)).max(50).optional()
})

const toggleTaskSchema = z.object({
  id: z.string().min(1),
  completed: z.boolean()
})

const taskIdSchema = z.object({
  id: z.string().min(1)
})

const taskIdsSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(500)
})

const createProjectSchema = z.object({
  name: z.string().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/)
})

const updateProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional()
})

const createSubtaskSchema = z.object({
  taskId: z.string().min(1),
  title: z.string().min(1).max(500)
})

const updateSubtaskSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1).max(500).optional(),
    completed: z.boolean().optional()
  })
  .refine((value) => value.title !== undefined || value.completed !== undefined, '没有要更新的字段')

const subtaskTaskIdSchema = z.object({
  taskId: z.string().min(1)
})

const createTagSchema = z.object({
  name: z.string().min(1).max(40)
})

const attachmentTaskSchema = z.object({
  taskId: z.string().min(1)
})

const attachmentPathsSchema = z.object({
  taskId: z.string().min(1),
  paths: z.array(z.string().min(1)).max(500)
})

const attachmentDataSchema = z.object({
  taskId: z.string().min(1),
  fileName: z.string().min(1).max(400),
  mimeType: z.string().max(200),
  // 反序列化后的字节在 Node 侧可能是 ArrayBuffer，也可能是视图；两者都收。
  data: z.custom<ArrayBuffer>(
    (value) => value instanceof ArrayBuffer || ArrayBuffer.isView(value),
    '附件内容无效'
  )
})

// 日历订阅：源配置（名称/地址/颜色/周期）走 zod；事件缓存只读，不接受写入。
const calendarSourceIdSchema = z.object({
  id: z.string().min(1)
})

const calendarSourceKindSchema = z.enum(['url', 'file'])

const createCalendarSourceSchema = z.object({
  name: z.string().min(1).max(80),
  kind: calendarSourceKindSchema,
  url: z.string().max(2000).nullable().optional(),
  filePath: z.string().max(2000).nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  refreshHours: z.number().int().min(0).max(168)
})

const updateCalendarSourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  enabled: z.boolean().optional(),
  refreshHours: z.number().int().min(0).max(168).optional()
})

// Split out so the smoke test can drop this one channel to exercise the
// renderer's failed-submit path, then put it back.
export function registerTaskCreate(): void {
  ipcMain.handle('tasks:create', (_event, input) => {
    const task = createTask(createTaskSchema.parse(input))
    rescheduleReminderScheduler()
    return task
  })
}

export function registerIpc(): void {
  ipcMain.handle('tasks:list', () => listTasks())

  registerTaskCreate()

  // 返回形状 { task: Task, spawned: Task | null }：spawned 是完成重复任务时
  // DB 在同一事务里生成的下一次实例（权威完整行），渲染层据此乐观插入。
  ipcMain.handle('tasks:update', (_event, input) => {
    const result = updateTask(updateTaskSchema.parse(input))
    rescheduleReminderScheduler()
    return result
  })

  ipcMain.handle('tasks:toggle', (_event, input) => {
    const { id, completed } = toggleTaskSchema.parse(input)
    const result = toggleTask(id, completed)
    rescheduleReminderScheduler()
    return result
  })

  ipcMain.handle('tasks:delete', (_event, input) => {
    const { id } = taskIdSchema.parse(input)
    deleteTask(id)
    rescheduleReminderScheduler()
  })

  ipcMain.handle('tasks:restore', (_event, input) => {
    const { id } = taskIdSchema.parse(input)
    const task = restoreTask(id)
    rescheduleReminderScheduler()
    return task
  })

  // Expired rows are purged before listing so the trash the user sees never
  // contains a task past its retention window. Hard-deleted tasks' attachment
  // directories follow the rows out — db only cascades the metadata.
  ipcMain.handle('tasks:list-deleted', () => {
    removeTaskAttachmentDirs(purgeExpiredDeleted(new Date().toISOString()))
    return listDeletedTasks()
  })

  ipcMain.handle('tasks:delete-forever', (_event, input) => {
    const { id } = taskIdSchema.parse(input)
    removeTaskAttachmentDirs(deleteTaskForever(id))
    rescheduleReminderScheduler()
  })

  // 多选批量：一个事务落库；彻底删除的附件目录随行一起清。
  ipcMain.handle('tasks:delete-many', (_event, input) => {
    const { ids } = taskIdsSchema.parse(input)
    deleteTasks(ids)
    rescheduleReminderScheduler()
  })

  ipcMain.handle('tasks:restore-many', (_event, input) => {
    const { ids } = taskIdsSchema.parse(input)
    const restored = restoreTasks(ids)
    rescheduleReminderScheduler()
    return restored
  })

  ipcMain.handle('tasks:delete-forever-many', (_event, input) => {
    const { ids } = taskIdsSchema.parse(input)
    const removed = deleteTasksForever(ids)
    removeTaskAttachmentDirs(removed)
    rescheduleReminderScheduler()
    return removed
  })

  ipcMain.handle('tasks:empty-trash', () => {
    removeTaskAttachmentDirs(emptyTrash())
    rescheduleReminderScheduler()
  })

  ipcMain.handle('subtasks:list', (_event, input) => {
    const { taskId } = subtaskTaskIdSchema.parse(input)
    return listSubtasks(taskId)
  })

  ipcMain.handle('subtasks:create', (_event, input) => {
    return createSubtask(createSubtaskSchema.parse(input))
  })

  ipcMain.handle('subtasks:update', (_event, input) => {
    return updateSubtask(updateSubtaskSchema.parse(input))
  })

  ipcMain.handle('subtasks:remove', (_event, input) => {
    const { id } = taskIdSchema.parse(input)
    deleteSubtask(id)
  })

  ipcMain.handle('projects:list', () => listProjects())

  ipcMain.handle('projects:create', (_event, input) => {
    return createProject(createProjectSchema.parse(input))
  })

  ipcMain.handle('projects:update', (_event, input) => {
    return updateProject(updateProjectSchema.parse(input))
  })

  ipcMain.handle('projects:delete', (_event, input) => {
    const { id } = taskIdSchema.parse(input)
    deleteProject(id)
    rescheduleReminderScheduler()
  })

  ipcMain.handle('tags:list', () => listTags())

  ipcMain.handle('tags:create', (_event, input) => {
    return createTag(createTagSchema.parse(input))
  })

  // 全局删除：外键 ON DELETE CASCADE 清掉所有 task_tags 关联，任务本身不动。
  ipcMain.handle('tags:remove', (_event, input) => {
    const { id } = taskIdSchema.parse(input)
    deleteTag(id)
  })

  ipcMain.handle('attachments:list', (_event, input) => {
    const { taskId } = attachmentTaskSchema.parse(input)
    return listAttachments(taskId)
  })

  // 原生多选对话框的父窗口从调用方取：设置/提醒窗口没有附件区，只有主窗
  // 可能发起；取不到就退回无父窗口对话框。
  ipcMain.handle('attachments:pick', (event, input) => {
    const { taskId } = attachmentTaskSchema.parse(input)
    const owner = BrowserWindow.fromWebContents(event.sender)
    return pickAttachments(taskId, owner && !owner.isDestroyed() ? owner : null)
  })

  ipcMain.handle('attachments:add-paths', (_event, input) => {
    const { taskId, paths } = attachmentPathsSchema.parse(input)
    return addAttachmentPaths(taskId, paths)
  })

  ipcMain.handle('attachments:add-data', (_event, input) => {
    return addAttachmentData(attachmentDataSchema.parse(input))
  })

  ipcMain.handle('attachments:remove', (_event, input) => {
    const { id } = taskIdSchema.parse(input)
    removeAttachment(id)
  })

  ipcMain.handle('attachments:open', (_event, input) => {
    const { id } = taskIdSchema.parse(input)
    return openAttachment(id)
  })

  // ---------- 日历订阅（来源只读展示，事件不进任务库） ----------
  ipcMain.handle('calendar:sources:list', () => listCalendarSources())

  ipcMain.handle('calendar:sources:add', (_event, input) => {
    return createCalendarSource(createCalendarSourceSchema.parse(input))
  })

  ipcMain.handle('calendar:sources:update', (_event, input) => {
    return updateCalendarSource(updateCalendarSourceSchema.parse(input))
  })

  ipcMain.handle('calendar:sources:remove', (_event, input) => {
    const { id } = calendarSourceIdSchema.parse(input)
    deleteCalendarSource(id)
  })

  ipcMain.handle('calendar:sources:refresh', (_event, input) => {
    const { id } = calendarSourceIdSchema.parse(input)
    return refreshCalendarSource(id)
  })

  ipcMain.handle('calendar:sources:refresh-all', () => refreshAllCalendarSources())

  ipcMain.handle('calendar:events:list', () => listCalendarEvents())

  ipcMain.handle('calendar:import-file', () => importCalendarFile())
}