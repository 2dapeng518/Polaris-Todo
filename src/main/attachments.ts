// 任务附件的文件存储层：元数据在 db.ts 的 attachments 表，字节落在
// <数据目录>/attachments/<taskId>/<attachmentId><ext>。
//
// 边界：
// - 数据目录由 index.ts 在 initDatabase 之后显式传入（与 dataLocation 同一份），
//   附件跟着「数据存放位置」走；数据目录迁移会复制整个 attachments/。
// - 沙箱渲染层不能读文件：图片经自定义协议 polaris-attachment://<id> 由本模块
//   按 id 查库后服务，路径永远由库里的 task_id/stored_name 拼出，不接受任意路径。
// - 硬删任务时 db 只删行（外键级联），磁盘目录由调用方把被删 id 交给
//   removeTaskAttachmentDirs 清掉。
import { nativeImage, protocol, shell, dialog } from 'electron'
import type { BrowserWindow } from 'electron'
import log from 'electron-log/main'
import { randomUUID } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { join, isAbsolute } from 'node:path'
import {
  ATTACHMENT_MAX_PER_TASK,
  ATTACHMENT_SCHEME,
  attachmentExtension,
  attachmentUrl,
  guessMimeType,
  isAttachmentOverLimit,
  isPreviewableImage,
  sanitizeAttachmentName
} from '../shared/attachments'
import { translate } from '../shared/i18n'
import { getCurrentLocale } from './locale'
import {
  countAttachmentRows,
  deleteAttachmentRow,
  getAttachmentRow,
  insertAttachmentRow,
  listAttachmentRows,
  type AttachmentRow
} from './db'
import type {
  AddAttachmentDataInput,
  Attachment,
  AttachmentAddResult,
  AttachmentRejectReason,
  AttachmentRejection
} from '../shared/types'

let attachmentsRoot = ''

/** 初始化存储根目录：指数组目录下的 attachments/，不主动创建（首次写入时建）。
 *  必须在 initDatabase 之后、任何附件 IPC 之前调用。 */
export function initAttachments(dataDirectory: string): void {
  attachmentsRoot = join(dataDirectory, 'attachments')
}

/** 数据目录迁移用：当前附件根目录（未初始化时为空串，调用方跳过复制）。 */
export function getAttachmentsDirectory(): string {
  return attachmentsRoot
}

/** taskId 直接参与路径拼接，来自库内仍做一层防穿越；示例任务的 id 形如
 *  sample-task-1，不能按 UUID 卡死，只拦路径分隔与相对段。 */
function isSafeSegment(value: string): boolean {
  return (
    value.length > 0 &&
    value !== '.' &&
    value !== '..' &&
    !value.includes('/') &&
    !value.includes('\\')
  )
}

function filePathOf(row: Pick<AttachmentRow, 'task_id' | 'stored_name'>): string {
  return join(attachmentsRoot, row.task_id, row.stored_name)
}

/** 备份导入/导出共用的路径门禁：库内数据仍视为不可信输入，段只能是单层名。 */
export function isSafeAttachmentSegment(value: string): boolean {
  return isSafeSegment(value)
}

/** 附件源文件路径；不安全的 task_id/stored_name 返回 null，调用方跳过。 */
export function attachmentFilePath(
  row: Pick<AttachmentRow, 'task_id' | 'stored_name'>
): string | null {
  if (!isSafeSegment(row.task_id) || !isSafeSegment(row.stored_name)) return null
  return join(attachmentsRoot, row.task_id, row.stored_name)
}

/** 恢复附件时的目标路径：storedName 由调用方生成并再次过门禁。 */
export function attachmentStoragePath(taskId: string, storedName: string): string | null {
  if (!attachmentsRoot || !isSafeSegment(taskId) || !isSafeSegment(storedName)) return null
  return join(attachmentsRoot, taskId, storedName)
}

function mapAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    taskId: row.task_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    size: row.size,
    createdAt: row.created_at,
    url: attachmentUrl(row.id)
  }
}

function reject(fileName: string, reason: AttachmentRejectReason): AttachmentRejection {
  return { fileName, reason }
}

/** 落一条附件：先校验额度，再建目录写文件，最后插行；插行失败回收文件。
 *  返回新行或拒绝原因。调用方负责批量循环与计数。 */
function saveOne(input: {
  taskId: string
  fileName: string
  mimeType: string
  size: number
  createdAt: string
  write: (destination: string) => void
}): { attachment?: Attachment; rejection?: AttachmentRejection } {
  const fileName = sanitizeAttachmentName(input.fileName)
  if (input.size <= 0) return { rejection: reject(fileName, 'empty') }
  if (isAttachmentOverLimit(input.size)) return { rejection: reject(fileName, 'too-large') }

  const id = randomUUID()
  const storedName = `${id}${attachmentExtension(fileName)}`
  const directory = join(attachmentsRoot, input.taskId)
  const destination = join(directory, storedName)
  try {
    mkdirSync(directory, { recursive: true })
    input.write(destination)
  } catch (error) {
    log.warn('Attachment write failed:', destination, error)
    try {
      if (existsSync(destination)) unlinkSync(destination)
    } catch {
      // 半成品清理失败只留日志，不掩盖原始错误。
    }
    return { rejection: reject(fileName, 'write-failed') }
  }

  try {
    insertAttachmentRow({
      id,
      taskId: input.taskId,
      fileName,
      mimeType: input.mimeType || guessMimeType(fileName),
      size: input.size,
      storedName,
      createdAt: input.createdAt
    })
  } catch (error) {
    log.warn('Attachment insert failed, removing file:', destination, error)
    try {
      unlinkSync(destination)
    } catch {
      // 同上：文件成了孤儿也好过把错误吞掉。
    }
    return { rejection: reject(fileName, 'write-failed') }
  }

  const row = getAttachmentRow(id)
  return row ? { attachment: mapAttachment(row) } : { rejection: reject(fileName, 'write-failed') }
}

/** 剩余额度：批量添加时一次算出，后续每条自减，避免逐条 count。 */
function remainingSlots(taskId: string): number {
  return Math.max(0, ATTACHMENT_MAX_PER_TASK - countAttachmentRows(taskId))
}

/** 批量写入的公共骨架：顺序处理，同批 createdAt 顺延 1ms 保证列表顺序稳定
 *  （ISO 时间戳只到毫秒，同一毫秒内按 id 字典序会打乱用户拖入的顺序）。 */
function saveBatch(
  taskId: string,
  files: Array<{ fileName: string; mimeType: string; size: number; write: (dest: string) => void }>
): AttachmentAddResult {
  const added: Attachment[] = []
  const rejected: AttachmentRejection[] = []
  let slots = remainingSlots(taskId)
  const base = Date.now()
  files.forEach((file, index) => {
    if (slots <= 0) {
      rejected.push(reject(sanitizeAttachmentName(file.fileName), 'limit'))
      return
    }
    const result = saveOne({
      taskId,
      fileName: file.fileName,
      mimeType: file.mimeType,
      size: file.size,
      createdAt: new Date(base + index).toISOString(),
      write: file.write
    })
    if (result.attachment) {
      added.push(result.attachment)
      slots -= 1
    } else if (result.rejection) {
      rejected.push(result.rejection)
    }
  })
  return { added, rejected }
}

export function listAttachments(taskId: string): Attachment[] {
  return listAttachmentRows(taskId).map(mapAttachment)
}

/** 原生多选文件对话框。取消即空结果；owner 缺省时退回无父窗口对话框。 */
export async function pickAttachments(
  taskId: string,
  owner: BrowserWindow | null
): Promise<AttachmentAddResult> {
  const options: Electron.OpenDialogOptions = {
    title: translate(getCurrentLocale(), 'native.attachmentPickerTitle'),
    properties: ['openFile', 'multiSelections']
  }
  const result = owner
    ? await dialog.showOpenDialog(owner, options)
    : await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return { added: [], rejected: [] }
  return addAttachmentPaths(taskId, result.filePaths)
}

/** 拖放路径入口：stat 校验 + copyFileSync（不把文件读进内存）。 */
export function addAttachmentPaths(taskId: string, paths: string[]): AttachmentAddResult {
  const files = paths.map((path) => {
    const fileName = sanitizeAttachmentName(path)
    try {
      // 只收绝对路径：相对路径会相对应用 cwd 解析，等于给「拖放」开了个
      // 读安装目录文件的暗门。webUtils 给出的路径永远是绝对路径。
      if (!isAbsolute(path)) throw new Error('not absolute')
      const stat = statSync(path)
      if (!stat.isFile()) {
        return { fileName, mimeType: '', size: -1, write: () => {} }
      }
      return {
        fileName,
        mimeType: guessMimeType(fileName),
        size: stat.size,
        write: (destination: string) => copyFileSync(path, destination)
      }
    } catch (error) {
      log.warn('Attachment source unreadable:', path, error)
      return { fileName, mimeType: '', size: -1, write: () => {} }
    }
  })
  // size -1 在 saveOne 里按 empty 拒；为给出更准确的 read-failed，这里先分流。
  const readable = files.filter((file) => file.size >= 0)
  const unreadable = files
    .filter((file) => file.size < 0)
    .map((file) => reject(file.fileName, 'read-failed'))
  const result = saveBatch(taskId, readable)
  return { added: result.added, rejected: [...unreadable, ...result.rejected] }
}

/** 粘贴 / 无路径拖放入口：字节经 IPC 传来，writeFileSync 落盘。 */
export function addAttachmentData(input: AddAttachmentDataInput): AttachmentAddResult {
  const fileName = sanitizeAttachmentName(input.fileName || 'file')
  let size = 0
  try {
    size = input.data.byteLength
  } catch {
    return { added: [], rejected: [reject(fileName, 'read-failed')] }
  }
  return saveBatch(input.taskId, [
    {
      fileName,
      mimeType: input.mimeType || guessMimeType(fileName),
      size,
      write: (destination: string) => writeFileSync(destination, new Uint8Array(input.data))
    }
  ])
}

/** 删除单条附件：先删行（UI 立即消失），再尽力删文件与空目录；文件删失败
 *  只留孤儿，绝不把删除动作回滚成「行还在但文件没了」。 */
export function removeAttachment(id: string): void {
  const row = getAttachmentRow(id)
  if (!row) return
  deleteAttachmentRow(id)
  thumbCache.delete(id)
  const path = filePathOf(row)
  try {
    if (existsSync(path)) unlinkSync(path)
    const directory = join(attachmentsRoot, row.task_id)
    if (existsSync(directory) && statSync(directory).isDirectory()) {
      rmSync(directory, { recursive: false })
    }
  } catch {
    // 目录非空（同任务还有其他附件）时 rmSync 会失败，这是正常路径。
  }
}

/** 硬删任务后的目录清理：整个 <taskId>/ 递归删除。 */
export function removeTaskAttachmentDirs(taskIds: string[]): void {
  if (!attachmentsRoot) return
  for (const taskId of taskIds) {
    if (!isSafeSegment(taskId)) continue
    try {
      rmSync(join(attachmentsRoot, taskId), { recursive: true, force: true })
    } catch (error) {
      log.warn('Attachment directory removal failed:', taskId, error)
    }
  }
}

/** 用系统默认程序打开附件；返回空串表示成功（shell.openPath 语义）。 */
export async function openAttachment(id: string): Promise<string> {
  const row = getAttachmentRow(id)
  if (!row) return 'missing'
  const path = filePathOf(row)
  if (!existsSync(path)) return 'missing'
  return shell.openPath(path)
}

// ---------- 缩略图 ----------
// 详情里的图片卡只显示 128px 宽：原图可能有 10MB，直接让 Chromium 解码大图
// 会吃内存。nativeImage 解码 → resize → PNG，按 id 缓存（FIFO 上限 64 张）。
// nativeImage 不认的格式（webp/avif）回退原图，浏览器自己能显示。
const THUMB_WIDTH = 128
const THUMB_CACHE_LIMIT = 64
const thumbCache = new Map<string, { data: Buffer; mime: string }>()

function thumbnailBytes(row: AttachmentRow): { data: Buffer; mime: string } | null {
  const cached = thumbCache.get(row.id)
  if (cached) return cached
  const source = filePathOf(row)
  if (!existsSync(source)) return null
  const image = nativeImage.createFromPath(source)
  if (image.isEmpty()) return null
  const resized = image.resize({ width: THUMB_WIDTH, quality: 'good' })
  const data = resized.toPNG()
  if (data.length === 0) return null
  if (thumbCache.size >= THUMB_CACHE_LIMIT) {
    const oldest = thumbCache.keys().next().value
    if (oldest !== undefined) thumbCache.delete(oldest)
  }
  const entry = { data, mime: 'image/png' }
  thumbCache.set(row.id, entry)
  return entry
}

/** 自定义协议：polaris-attachment://<id>[?thumb=1]。
 *  只对白名单图片返回可执行的 image/* MIME；其余一律 octet-stream + attachment，
 *  即使被直接导航也只会下载，不会被当成活动内容渲染。 */
export function registerAttachmentProtocol(): void {
  protocol.handle(ATTACHMENT_SCHEME, (request) => {
    try {
      const url = new URL(request.url)
      const raw = url.hostname || url.pathname.replace(/^\/+/, '')
      const id = decodeURIComponent(raw)
      if (!/^[0-9a-fA-F-]{36}$/.test(id)) return new Response(null, { status: 404 })
      const row = getAttachmentRow(id)
      if (!row) return new Response(null, { status: 404 })
      const path = filePathOf(row)
      if (!existsSync(path)) return new Response(null, { status: 404 })

      const previewable = isPreviewableImage(row.mime_type)
      if (url.searchParams.get('thumb') === '1') {
        const thumb = thumbnailBytes(row)
        if (thumb) {
          return new Response(new Uint8Array(thumb.data), {
            headers: {
              'content-type': thumb.mime,
              'content-length': String(thumb.data.length),
              'cache-control': 'no-store',
              'x-content-type-options': 'nosniff'
            }
          })
        }
      }

      const data = readFileSync(path)
      const headers: Record<string, string> = {
        'content-type': previewable ? row.mime_type : 'application/octet-stream',
        'content-length': String(data.length),
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff'
      }
      if (!previewable) {
        headers['content-disposition'] =
          `attachment; filename*=UTF-8''${encodeURIComponent(row.file_name)}`
      }
      return new Response(new Uint8Array(data), { headers })
    } catch (error) {
      log.warn('Attachment protocol request failed:', error)
      return new Response(null, { status: 500 })
    }
  })
}