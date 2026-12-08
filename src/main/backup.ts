import { randomUUID } from 'node:crypto'
import { createWriteStream, statSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { ZipFile } from 'yazl'
import { openPromise, type Entry } from 'yauzl'
import { ATTACHMENT_MAX_BYTES, attachmentExtension, guessMimeType, sanitizeAttachmentName } from '../shared/attachments'
import { translate, type Locale } from '../shared/i18n'
import { isUnsafeArchivePath } from '../shared/backupPaths'
import type {
  BackupAttachment,
  BackupData,
  BackupProgress,
  BackupSettings,
  BackupSummary,
  BackupTask,
  Task
} from '../shared/types'
import {
  attachmentFilePath,
  attachmentStoragePath,
  isSafeAttachmentSegment
} from './attachments'
import { backupSchema, LATEST_BACKUP_SCHEMA_VERSION, type ParsedBackup } from './backupSchema'
import {
  exportBackup,
  getAttachmentRow,
  getTask,
  importBackup,
  importBackupCalendarSources,
  insertAttachmentRow,
  listAllAttachmentRows,
  listCalendarSources,
  type ImportCounts
} from './db'
import log from 'electron-log/main'

// 完整备份 = manifest.json + attachments/<taskId>/<storedName>，单 ZIP 便携。
// 自动备份也写同一格式；旧 JSON 仍可导入，只是没有附件。
// 条目读取全部走白名单路径 + 大小上限；manifest 里的 storedName 只用于在包内
// 定位，导入时目标文件名重新生成，绝不把压缩包路径直接拼进数据目录。

const MAX_BACKUP_ENTRIES = 50_000
const MAX_BACKUP_TOTAL_BYTES = 8 * 1024 * 1024 * 1024
const MAX_MANIFEST_BYTES = 50 * 1024 * 1024
const MANIFEST_ENTRY = 'manifest.json'

/** 读备份时的失败类别。用户只看翻译好的一句话，原始异常只进日志。 */
export type BackupReadErrorCode =
  | 'newerVersion'
  | 'invalid'
  | 'corrupt'
  | 'tooLarge'
  | 'unsafe'
  | 'missingManifest'

export class BackupReadError extends Error {
  constructor(readonly code: BackupReadErrorCode) {
    super(code)
  }
}

/** 把失败类别翻成用户看得懂的一句话（主进程与设置页共用同一份文案）。 */
export function backupReadErrorMessage(locale: Locale, code: BackupReadErrorCode): string {
  return translate(locale, `native.backupRead.${code}`)
}

/** 任何读备份的异常 → 类别：BackupReadError 原样取类别，其余一律按「无效」处理。 */
export function backupReadErrorCode(error: unknown): BackupReadErrorCode {
  return error instanceof BackupReadError ? error.code : 'invalid'
}

/** 进度回报的节流：至少前进 1% 或间隔 200ms 才发一次，收尾一定补一次 done === total。 */
function progressReporter(onProgress: ((done: number, total: number) => void) | undefined, total: number) {
  if (!onProgress) return { tick: () => {}, finish: () => {} }
  let lastRatio = -1
  let lastAt = 0
  return {
    tick: (done: number): void => {
      const clamped = Math.min(done, total)
      const ratio = total > 0 ? clamped / total : 1
      const now = Date.now()
      if (ratio - lastRatio >= 0.01 || now - lastAt >= 200) {
        lastRatio = ratio
        lastAt = now
        onProgress(clamped, total)
      }
    },
    finish: (): void => onProgress(total, total)
  }
}

export type FullBackupFile = {
  meta: BackupAttachment
  path: string
}

export type FullBackup = {
  manifest: BackupData
  files: FullBackupFile[]
  /** 库里有行、磁盘文件缺失的附件数；备份里不写这些假元数据。 */
  missing: number
}

export type FullImportCounts = ImportCounts & {
  attachmentsImported: number
  attachmentsSkipped: number
  attachmentsMissing: number
}

function toBackupTask(task: Task): BackupTask {
  const {
    subtaskTotal: _subtaskTotal,
    subtaskDone: _subtaskDone,
    attachmentCount: _attachmentCount,
    tags: _tags,
    ...rest
  } = task
  return rest
}

/** 全量收集当前库 + 磁盘上真实存在的附件；软删任务也包含（回收站属于备份）。
 *  settings 是调用方收集好的应用设置（白名单），带上即写成 v8 清单。 */
export function collectFullBackup(settings?: BackupSettings): FullBackup {
  const { projects, tasks, tags, taskTags, subtasks } = exportBackup()
  const backupTasks = tasks.map(toBackupTask)
  const taskIds = new Set(backupTasks.map((task) => task.id))
  const files: FullBackupFile[] = []
  let missing = 0

  // 订阅源只导出配置；运行态（上次同步/错误）与事件缓存都不进备份。
  const calendarSources = listCalendarSources().map(
    ({ lastCheckedAt: _lastCheckedAt, lastError: _lastError, ...rest }) => rest
  )

  for (const row of listAllAttachmentRows()) {
    if (!taskIds.has(row.task_id)) continue
    const source = attachmentFilePath(row)
    if (!source) {
      missing += 1
      continue
    }
    let size = row.size
    try {
      const info = statSync(source)
      if (!info.isFile()) {
        missing += 1
        continue
      }
      size = info.size
    } catch {
      missing += 1
      continue
    }
    files.push({
      path: source,
      meta: {
        id: row.id,
        taskId: row.task_id,
        fileName: row.file_name,
        mimeType: row.mime_type,
        size,
        storedName: row.stored_name,
        createdAt: row.created_at
      }
    })
  }

  return {
    manifest: {
      schemaVersion: LATEST_BACKUP_SCHEMA_VERSION,
      app: 'polaris',
      exportedAt: new Date().toISOString(),
      projects,
      tasks: backupTasks,
      tags,
      taskTags,
      subtasks,
      attachments: files.map((file) => file.meta),
      calendarSources,
      ...(settings ? { settings } : {})
    },
    files,
    missing
  }
}

function archivePathOf(attachment: BackupAttachment): string | null {
  if (
    !isSafeAttachmentSegment(attachment.taskId) ||
    !isSafeAttachmentSegment(attachment.storedName)
  ) {
    return null
  }
  return `attachments/${attachment.taskId}/${attachment.storedName}`
}

export type WriteBackupOptions = {
  /** 写进清单的应用设置（v8）；不传则清单不带设置。 */
  settings?: BackupSettings
  /** 进度回报：已写字节 / 总字节（清单 + 附件）。 */
  onProgress?: (done: number, total: number) => void
}

/** 写完整 ZIP：manifest 先写入，附件按 store（不压缩）加入；先写临时文件再改名。 */
export async function writeBackupZip(
  targetPath: string,
  options: WriteBackupOptions = {}
): Promise<{ attachments: number; missing: number }> {
  const full = collectFullBackup(options.settings)
  const tempPath = `${targetPath}.${randomUUID().slice(0, 8)}.tmp`
  const manifestBytes = Buffer.from(JSON.stringify(full.manifest, null, 2))
  const totalBytes =
    manifestBytes.length + full.files.reduce((sum, file) => sum + file.meta.size, 0)
  const progress = progressReporter(options.onProgress, totalBytes)

  try {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      const zip = new ZipFile()
      const output = createWriteStream(tempPath)
      let written = 0
      const fail = (error: Error): void => {
        output.destroy()
        rejectPromise(error)
      }
      zip.on('error', fail)
      output.on('error', fail)
      output.on('close', () => resolvePromise())
      // 进度按实际写出的字节计：挂在压缩流的读出侧，与 pipe 并行收同一份数据。
      zip.outputStream.on('data', (chunk: Buffer | string) => {
        written += chunk.length
        progress.tick(written)
      })
      zip.outputStream.pipe(output)

      zip.addBuffer(manifestBytes, MANIFEST_ENTRY)
      for (const file of full.files) {
        const archivePath = archivePathOf(file.meta)
        if (!archivePath) {
          log.warn('Backup skipped unsafe attachment path:', file.meta.storedName)
          continue
        }
        // 图片/PDF 等已是压缩格式，store 省 CPU；manifest 仍 deflate。
        zip.addFile(file.path, archivePath, { compress: false })
      }
      zip.end()
    })
    await rename(tempPath, targetPath)
    progress.finish()
    return { attachments: full.files.length, missing: full.missing }
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {})
    throw error
  }
}

export type ReadFullBackup = {
  manifest: ParsedBackup
  files: Map<string, string>
  tempDir: string
}

function isSymlinkEntry(entry: Entry): boolean {
  return ((entry.externalFileAttributes >>> 16) & 0o170000) === 0o120000
}

function isWithin(root: string, target: string): boolean {
  const normalizedRoot = resolve(root)
  const normalizedTarget = resolve(target)
  return normalizedTarget === normalizedRoot || normalizedTarget.startsWith(normalizedRoot + sep)
}

export type ReadBackupOptions = {
  /** 进度回报：已处理条目 / 总条目（清单 + 附件 + 目录项）。 */
  onProgress?: (done: number, total: number) => void
}

/** 解到临时目录；manifest 与 attachments/ 之外的安全条目忽略，越界路径直接拒绝。
 *  失败一律抛 BackupReadError（带类别），调用方翻成用户看得懂的一句话。 */
export async function readBackupZip(
  zipPath: string,
  options: ReadBackupOptions = {}
): Promise<ReadFullBackup> {
  const tempDir = await mkdtemp(join(tmpdir(), 'polaris-backup-'))
  try {
    const zip = await openPromise(zipPath, {
      lazyEntries: true,
      autoClose: true,
      validateEntrySizes: true,
      strictFileNames: true
    }).catch(() => {
      throw new BackupReadError('invalid')
    })
    const files = new Map<string, string>()
    let entryCount = 0
    let totalBytes = 0
    const progress = progressReporter(options.onProgress, zip.entryCount)

    await new Promise<void>((resolvePromise, rejectPromise) => {
      let settled = false
      const fail = (code: BackupReadErrorCode): void => {
        if (settled) return
        settled = true
        try {
          zip.close()
        } catch {
          // 已关闭
        }
        rejectPromise(new BackupReadError(code))
      }
      zip.on('error', () => fail('corrupt'))
      zip.on('end', () => {
        if (!settled) {
          settled = true
          progress.finish()
          resolvePromise()
        }
      })
      zip.on('entry', (entry: Entry) => {
        void (async () => {
          try {
            entryCount += 1
            progress.tick(entryCount)
            if (entry.fileName.endsWith('/')) {
              zip.readEntry()
              return
            }
            if (entryCount > MAX_BACKUP_ENTRIES) throw new BackupReadError('tooLarge')
            totalBytes += entry.uncompressedSize
            if (totalBytes > MAX_BACKUP_TOTAL_BYTES) throw new BackupReadError('tooLarge')
            if (isUnsafeArchivePath(entry.fileName)) throw new BackupReadError('unsafe')
            if (isSymlinkEntry(entry)) throw new BackupReadError('unsafe')

            const isManifest = entry.fileName === MANIFEST_ENTRY
            const isAttachment = entry.fileName.startsWith('attachments/')
            if (!isManifest && !isAttachment) {
              zip.readEntry()
              return
            }
            if (isManifest && entry.uncompressedSize > MAX_MANIFEST_BYTES) {
              throw new BackupReadError('tooLarge')
            }
            if (!isWithin(tempDir, join(tempDir, entry.fileName))) {
              throw new BackupReadError('unsafe')
            }

            const destination = join(tempDir, entry.fileName)
            await mkdir(dirname(destination), { recursive: true })
            const stream = await zip.openReadStreamPromise(entry)
            await pipeline(stream, createWriteStream(destination))
            files.set(entry.fileName, destination)
            zip.readEntry()
          } catch (error) {
            fail(error instanceof BackupReadError ? error.code : 'corrupt')
          }
        })()
      })
      zip.readEntry()
    })

    const manifestPath = files.get(MANIFEST_ENTRY)
    if (!manifestPath) throw new BackupReadError('missingManifest')
    return { manifest: parseManifest(await readFile(manifestPath, 'utf8')), files, tempDir }
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {})
    throw error
  }
}

/** 清单文本 → 校验后的备份。版本比当前应用新、内容不是合法备份、文本损坏，
 *  各自有明确的类别，用户看到的是一句人话而不是校验器的原始报错。 */
function parseManifest(text: string): ParsedBackup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupReadError('corrupt')
  }
  const declared = (raw as { schemaVersion?: unknown } | null)?.schemaVersion
  if (typeof declared === 'number' && declared > LATEST_BACKUP_SCHEMA_VERSION) {
    throw new BackupReadError('newerVersion')
  }
  const parsed = backupSchema.safeParse(raw)
  if (!parsed.success) throw new BackupReadError('invalid')
  return parsed.data
}

/** 旧 JSON / 手工导出的清单：没有附件文件，attachments 默认为空。 */
export async function readBackupJson(jsonPath: string): Promise<ParsedBackup> {
  const text = await readFile(jsonPath, 'utf8').catch(() => {
    throw new BackupReadError('invalid')
  })
  return parseManifest(text)
}

function summarizeManifest(raw: unknown): BackupSummary {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const count = (value: unknown): number => (Array.isArray(value) ? value.length : 0)
  return {
    schemaVersion: typeof record.schemaVersion === 'number' ? record.schemaVersion : 0,
    exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : null,
    taskCount: count(record.tasks),
    projectCount: count(record.projects),
    attachmentCount: count(record.attachments),
    hasSettings: record.settings !== null && typeof record.settings === 'object'
  }
}

/** 只读清单的内容预览：ZIP 只解 manifest.json 一个条目（不解压附件），旧 JSON
 *  直接读文件。刻意宽松——版本更新的备份也给出预览，真正导入时才按版本拒绝。 */
export async function readBackupSummary(filePath: string): Promise<BackupSummary> {
  const extension = extname(filePath).toLowerCase()
  if (extension !== '.zip') {
    const info = await stat(filePath).catch(() => {
      throw new BackupReadError('invalid')
    })
    if (info.size > MAX_MANIFEST_BYTES) throw new BackupReadError('tooLarge')
    const text = await readFile(filePath, 'utf8').catch(() => {
      throw new BackupReadError('corrupt')
    })
    try {
      return summarizeManifest(JSON.parse(text))
    } catch {
      throw new BackupReadError('corrupt')
    }
  }

  const zip = await openPromise(filePath, {
    lazyEntries: true,
    autoClose: false
  }).catch(() => {
    throw new BackupReadError('invalid')
  })
  try {
    const text = await new Promise<string>((resolvePromise, rejectPromise) => {
      zip.on('error', () => rejectPromise(new BackupReadError('corrupt')))
      zip.on('end', () => rejectPromise(new BackupReadError('missingManifest')))
      zip.on('entry', (entry: Entry) => {
        if (entry.fileName !== MANIFEST_ENTRY) {
          zip.readEntry()
          return
        }
        if (entry.uncompressedSize > MAX_MANIFEST_BYTES) {
          rejectPromise(new BackupReadError('tooLarge'))
          return
        }
        void (async () => {
          try {
            const stream = await zip.openReadStreamPromise(entry)
            const chunks: Buffer[] = []
            for await (const chunk of stream) chunks.push(chunk as Buffer)
            resolvePromise(Buffer.concat(chunks).toString('utf8'))
          } catch {
            rejectPromise(new BackupReadError('corrupt'))
          }
        })()
      })
      zip.readEntry()
    })
    try {
      return summarizeManifest(JSON.parse(text))
    } catch {
      throw new BackupReadError('corrupt')
    }
  } finally {
    zip.close()
  }
}

function safeFileName(value: string, fallback: string): string {
  const cleaned = sanitizeAttachmentName(value)
  return cleaned === 'file' && !value.trim() ? fallback : cleaned
}

/** 备份里的 MIME 当不可信输入：只接受 type/subtype，防协议响应头注入。 */
function safeMimeType(value: string, fileName: string): string {
  return /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(value)
    ? value
    : guessMimeType(fileName)
}

/**
 * 合并 manifest 并恢复附件。任务/项目仍按旧规则只增不覆盖；附件按 id 去重，
 * 所以对同一份备份重试导入可以补齐上次失败的附件，而不会重复。
 */
export async function importFullBackup(
  manifest: ParsedBackup,
  resolveFile: (attachment: BackupAttachment) => string | null
): Promise<FullImportCounts> {
  const counts = importBackup(manifest) as FullImportCounts
  // 订阅源配置按 id 幂等补入；事件缓存不导入，下一次刷新重建。
  importBackupCalendarSources(manifest.calendarSources ?? [])
  counts.attachmentsImported = 0
  counts.attachmentsSkipped = 0
  counts.attachmentsMissing = 0

  for (const attachment of manifest.attachments ?? []) {
    if (!getTask(attachment.taskId)) {
      counts.attachmentsMissing += 1
      continue
    }
    const existing = getAttachmentRow(attachment.id)
    if (existing) {
      counts.attachmentsSkipped += 1
      continue
    }
    if (
      !isSafeAttachmentSegment(attachment.taskId) ||
      !isSafeAttachmentSegment(attachment.storedName)
    ) {
      counts.attachmentsMissing += 1
      continue
    }

    const source = resolveFile(attachment)
    if (!source) {
      counts.attachmentsMissing += 1
      continue
    }
    let size = 0
    try {
      const info = statSync(source)
      if (!info.isFile()) throw new Error('not a file')
      size = info.size
      if (size > ATTACHMENT_MAX_BYTES) throw new Error('attachment too large')
    } catch {
      counts.attachmentsMissing += 1
      continue
    }

    const fileName = safeFileName(attachment.fileName, attachment.storedName)
    const extension =
      attachmentExtension(attachment.fileName) || attachmentExtension(attachment.storedName)
    const storedName = `${randomUUID()}${extension}`
    const destination = attachmentStoragePath(attachment.taskId, storedName)
    if (!destination) {
      counts.attachmentsMissing += 1
      continue
    }

    try {
      await mkdir(dirname(destination), { recursive: true })
      await copyFile(source, destination)
      insertAttachmentRow({
        id: attachment.id,
        taskId: attachment.taskId,
        fileName,
        mimeType: safeMimeType(attachment.mimeType, fileName),
        size,
        storedName,
        createdAt: attachment.createdAt
      })
      counts.attachmentsImported += 1
    } catch (error) {
      await rm(destination, { force: true }).catch(() => {})
      log.error('Backup attachment import failed:', attachment.id, error)
      counts.attachmentsMissing += 1
    }
  }

  return counts
}