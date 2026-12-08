import { z } from 'zod'
import { isLocale, type Locale } from '../shared/i18n'
import { isAppShortcutId, type AppShortcutId } from '../shared/shortcuts'
import { isAppTheme, type AppTheme } from '../shared/themes'
import { isWidgetSize, type WidgetSize } from '../shared/widgetSettings'
import type { BackupSettings } from '../shared/types'

/** 当前导出的备份格式版本；导入兼容 1 到这个数。 */
export const LATEST_BACKUP_SCHEMA_VERSION = 8

// v8 起带应用设置（白名单，未知键一律剥掉）。设置出错不应连累数据：整节解析
// 失败就当作没有设置（.catch(undefined)），数据照常导入；每一项真正套用前，
// 主进程各自的设置通道还会再校验一次，这里的校验只为不让明显非法的值进返回值。
const backupSettingsObject = z.object({
    theme: z.custom<AppTheme>((value) => isAppTheme(value)).optional(),
    locale: z.custom<Locale>((value) => isLocale(value)).optional(),
    shortcuts: z
      .record(
        z.custom<AppShortcutId>((value) => isAppShortcutId(value)),
        z.string().min(1).max(40)
      )
      .optional(),
    closeToTray: z.boolean().optional(),
    globalHotkey: z
      .object({
        enabled: z.boolean(),
        accelerator: z.string().min(1).max(40).optional()
      })
      .optional(),
    autoBackupIntervalHours: z
      .union([z.literal(0), z.literal(12), z.literal(24), z.literal(72), z.literal(168)])
      .optional(),
    autoBackupQuotaBytes: z.number().int().min(0).max(1024 ** 4).optional(),
    widget: z
      .object({
        enabled: z.boolean(),
        size: z.custom<WidgetSize>((value) => isWidgetSize(value)).optional()
      })
      .optional()
  })
// 旧备份没有 settings 这个键：先 optional 再解析，缺键与解析失败都按「没有设置」处理。
const backupSettingsSchema = z
  .unknown()
  .optional()
  .transform((value): BackupSettings | undefined => {
    const parsed = backupSettingsObject.safeParse(value)
    return parsed.success ? parsed.data : undefined
  })

// 备份文件整体校验：版本号/来源标识 + 项目/任务字段，重复任务必须带截止。
// 校验通过才落库，非法文件整体拒绝，绝不部分写入。
// 日期字段必须可解析：备份可能被手改或由第三方工具生成，而渲染层直接
// new Date(...) 后交给 date-fns format，非法值会抛 RangeError 并卸掉整棵
// React 树；同 ID 重导又会被跳过，应用内再也修不好。这里与 ipc.ts 的
// dateTimeSchema 同一把尺子：宁可整份拒绝，也不把坏行写进库。
const backupDateTimeSchema = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), '日期无效')

const backupProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  sortOrder: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string()
})

const backupTaskSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1).max(500),
    notes: z.string().max(20000),
    completed: z.boolean(),
    completedAt: backupDateTimeSchema.nullable(),
    dueAt: backupDateTimeSchema.nullable(),
    // v4 起带计划时间段；v1–v3 旧备份没有这三个字段，缺省即「未设置」。
    startAt: backupDateTimeSchema.nullable().optional().default(null),
    endAt: backupDateTimeSchema.nullable().optional().default(null),
    allDay: z.boolean().optional().default(false),
    remindAt: backupDateTimeSchema.nullable(),
    remindedAt: backupDateTimeSchema.nullable(),
    recurrenceRule: z.string().nullable(),
    // v6 起带重复推进锚点；旧备份没有该字段，缺省即「按到期日」。
    recurrenceAnchor: z.enum(['due', 'completion']).optional().default('due'),
    projectId: z.string().nullable(),
    priority: z.number().int().min(0).max(3),
    createdAt: backupDateTimeSchema,
    updatedAt: backupDateTimeSchema,
    deletedAt: backupDateTimeSchema.nullable()
  })
  .refine((task) => !task.recurrenceRule || task.dueAt, '重复任务需要截止时间')

const backupSubtaskSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  title: z.string().min(1).max(500),
  completed: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: z.string()
})

const backupTagSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
  createdAt: z.string()
})

const backupTaskTagSchema = z.object({
  taskId: z.string().min(1),
  tagId: z.string().min(1)
})

// 订阅源配置（v7）：事件缓存不进备份，导入后等下一次刷新重建。
const backupCalendarSourceSchema = z.object({
  id: z.string().min(1).max(200),
  name: z.string().min(1).max(80),
  url: z.string().max(2000).nullable(),
  filePath: z.string().max(2000).nullable(),
  kind: z.enum(['url', 'file']),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  enabled: z.boolean(),
  refreshHours: z.number().int().min(0).max(168),
  createdAt: z.string(),
  updatedAt: z.string()
})

// 单个附件元数据：storedName 只作为 ZIP 内定位键；导入时目标文件名重新生成，
// 绝不把备份里的相对路径直接拼到数据目录。
const backupAttachmentSchema = z.object({
  id: z.string().min(1).max(200),
  taskId: z.string().min(1).max(200),
  fileName: z.string().min(1).max(500),
  mimeType: z.string().max(200),
  size: z.number().int().min(0).max(100 * 1024 * 1024),
  storedName: z.string().min(1).max(300),
  createdAt: backupDateTimeSchema
})

export const backupSchema = z.object({
  // v1（无 subtasks）、v2（无 tags）、v3（无计划时间段）都继续可导入；v4 起带时间段，
  // v5 起带附件元数据，v6 起带重复推进锚点，v7 起带日历订阅源配置，v8 起带应用设置。
  schemaVersion: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
    z.literal(7),
    z.literal(LATEST_BACKUP_SCHEMA_VERSION)
  ]),
  app: z.literal('polaris'),
  exportedAt: z.string(),
  projects: z.array(backupProjectSchema),
  tasks: z.array(backupTaskSchema),
  // 旧备份没有这两个字段，缺省即「没有标签数据」。
  tags: z.array(backupTagSchema).optional().default([]),
  taskTags: z.array(backupTaskTagSchema).optional().default([]),
  // 旧备份没有这个字段，缺省即「没有子任务数据」。
  subtasks: z.array(backupSubtaskSchema).optional().default([]),
  // v5 起带附件元数据；v1–v4 与手工 JSON 都按「没有附件」处理。
  attachments: z.array(backupAttachmentSchema).optional().default([]),
  // v7 起带日历订阅源配置；旧备份缺省即「没有订阅」。
  calendarSources: z.array(backupCalendarSourceSchema).optional().default([]),
  // v8 起带应用设置；旧备份没有这个字段，解析失败的设置节按「没有设置」处理。
  settings: backupSettingsSchema
})

export type BackupSchema = typeof backupSchema
export type ParsedBackup = z.infer<typeof backupSchema>