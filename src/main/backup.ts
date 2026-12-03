import { randomUUID } from 'node:crypto'
import { createWriteStream, statSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { ZipFile } from 'yazl'
import { openPromise, type Entry } from 'yauzl'
import {
  ATTACHMENT_MAX_BYTES,
  attachmentExtension,
  guessMimeType,
  sanitizeAttachmentName
} from '../shared/attachments'
import { isUnsafeArchivePath } from '../shared/backupPaths'
import type { BackupAttachment, BackupData, BackupTask, Task } from '../shared/types'
import {
  attachmentFilePath,
  attachmentStoragePath,
  isSafeAttachmentSegment
} from './attachments'
import { backupSchema, type ParsedBackup } from './backupSchema'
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

/** 全量收集当前库 + 磁盘上真实存在的附件；软删任务也包含（回收站属于备份）。 */
export function collectFullBackup(): FullBackup {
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
      schemaVersion: 7,
      app: 'polaris',
      exportedAt: new Date().toISOString(),
      projects,
      tasks: backupTasks,
      tags,
      taskTags,
      subtasks,
      attachments: files.map((file) => file.meta),
      calendarSources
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

/** 写完整 ZIP：manifest 先写入，附件按 store（不压缩）加入；先写临时文件再改名。 */
export async function writeBackupZip(
  targetPath: string
): Promise<{ attachments: number; missing: number }> {
  const full = collectFullBackup()
  const tempPath = `${targetPath}.${randomUUID().slice(0, 8)}.tmp`

  try {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      const zip = new ZipFile()
      const output = createWriteStream(tempPath)
      const fail = (error: Error): void => {
        output.destroy()
        rejectPromise(error)
      }
      zip.on('error', fail)
      output.on('error', fail)
      output.on('close', () => resolvePromise())
      zip.outputStream.pipe(output)

      zip.addBuffer(Buffer.from(JSON.stringify(full.manifest, null, 2)), MANIFEST_ENTRY)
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

/** 解到临时目录；manifest 与 attachments/ 之外的安全条目忽略，越界路径直接拒绝。 */
export async function readBackupZip(zipPath: string): Promise<ReadFullBackup> {
  const tempDir = await mkdtemp(join(tmpdir(), 'polaris-backup-'))
  try {
    const zip = await openPromise(zipPath, {
      lazyEntries: true,
      autoClose: true,
      validateEntrySizes: true,
      strictFileNames: true
    })
    const files = new Map<string, string>()
    let entryCount = 0
    let totalBytes = 0

    await new Promise<void>((resolvePromise, rejectPromise) => {
      let settled = false
      const fail = (error: Error): void => {
        if (settled) return
        settled = true
        try {
          zip.close()
        } catch {
          // 已关闭
        }
        rejectPromise(error)
      }
      zip.on('error', fail)
      zip.on('end', () => {
        if (!settled) {
          settled = true
          resolvePromise()
        }
      })
      zip.on('entry', (entry: Entry) => {
        void (async () => {
          try {
            if (entry.fileName.endsWith('/')) {
              zip.readEntry()
              return
            }
            entryCount += 1
            if (entryCount > MAX_BACKUP_ENTRIES) throw new Error('备份条目过多')
            totalBytes += entry.uncompressedSize
            if (totalBytes > MAX_BACKUP_TOTAL_BYTES) throw new Error('备份解压后过大')
            if (isUnsafeArchivePath(entry.fileName)) throw new Error('备份包含非法路径')
            if (isSymlinkEntry(entry)) throw new Error('备份包含符号链接')

            const isManifest = entry.fileName === MANIFEST_ENTRY
            const isAttachment = entry.fileName.startsWith('attachments/')
            if (!isManifest && !isAttachment) {
              zip.readEntry()
              return
            }
            if (isManifest && entry.uncompressedSize > MAX_MANIFEST_BYTES) {
              throw new Error('备份清单过大')
            }
            if (!isWithin(tempDir, join(tempDir, entry.fileName))) {
              throw new Error('备份路径越界')
            }

            const destination = join(tempDir, entry.fileName)
            await mkdir(dirname(destination), { recursive: true })
            const stream = await zip.openReadStreamPromise(entry)
            await pipeline(stream, createWriteStream(destination))
            files.set(entry.fileName, destination)
            zip.readEntry()
          } catch (error) {
            fail(error instanceof Error ? error : new Error(String(error)))
          }
        })()
      })
      zip.readEntry()
    })

    const manifestPath = files.get(MANIFEST_ENTRY)
    if (!manifestPath) throw new Error('备份缺少 manifest.json')
    const raw = await readFile(manifestPath, 'utf8')
    const parsed = backupSchema.parse(JSON.parse(raw))
    return { manifest: parsed, files, tempDir }
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {})
    throw error
  }
}

/** 旧 JSON / 手工导出的清单：没有附件文件，attachments 默认为空。 */
export async function readBackupJson(jsonPath: string): Promise<ParsedBackup> {
  return backupSchema.parse(JSON.parse(await readFile(jsonPath, 'utf8')))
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