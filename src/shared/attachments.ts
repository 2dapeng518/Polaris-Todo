// 附件的纯函数与常量：主进程（存储/校验）与渲染层（展示/文案）共用。
// 这里不碰文件系统，也不碰 Electron——verify-pure 能直接 import 真值表。

/** 单文件上限 20MB：对齐待办类产品的事实标准档位（20–25MB）。 */
export const ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024

/** 单任务附件数量上限：与主流付费档的 20–39 个区间取低值，本地磁盘不按量计费，
 *  这个数字只防误操作（一次拖进一整个文件夹）。 */
export const ATTACHMENT_MAX_PER_TASK = 20

/** 自定义协议：渲染层用 `polaris-attachment://<id>` 直接引用附件文件。
 *  sandbox 下不能用 file://，主进程注册 scheme 后按 id 查库再服务文件。 */
export const ATTACHMENT_SCHEME = 'polaris-attachment'

export function attachmentUrl(id: string): string {
  return `${ATTACHMENT_SCHEME}://${id}`
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm'
}

/** 只允许这些图片在详情里内联缩略图与灯箱。SVG 刻意不在名单里：自定义协议
 *  返回可解析的 SVG 文档等于给本地文件开一个脚本执行面，第一版只按文件行展示。 */
const PREVIEWABLE_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/bmp',
  'image/avif'
])

/** 文件名清洗：去掉路径（拖放时可能带目录）、Windows 非法字符与控制字符，
 *  裁到 200 字符；清空后落一个保底名，绝不产生空文件名。 */
export function sanitizeAttachmentName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? ''
  const cleaned = base
    .replace(/[\u0000-\u001f<>:"|?*]/g, '')
    .trim()
    .slice(0, 200)
  return cleaned.length > 0 && cleaned !== '.' && cleaned !== '..' ? cleaned : 'file'
}

/** 存储扩展名：只认 1–12 位字母数字，其余（含超长/带点的）一律忽略。 */
export function attachmentExtension(fileName: string): string {
  const match = /\.([a-z0-9]{1,12})$/i.exec(fileName.trim())
  return match ? `.${match[1].toLowerCase()}` : ''
}

/** 扩展名兜底推断 MIME：拖放/粘贴拿不到 mime 时用，未知一律 octet-stream。 */
export function guessMimeType(fileName: string): string {
  const extension = attachmentExtension(fileName).slice(1)
  return MIME_BY_EXT[extension] ?? 'application/octet-stream'
}

export function isPreviewableImage(mimeType: string): boolean {
  return PREVIEWABLE_IMAGE_MIMES.has(mimeType.toLowerCase())
}

/** 人类可读体积：1.5 MB / 20 MB / 820 B。渲染层与冒烟共用同一份，
 *  避免 UI 里出现 20.0 MB 这类与上限文案打架的格式。 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  const text = index === 0 || value >= 10 ? String(Math.round(value)) : value.toFixed(1)
  return `${text} ${units[index]}`
}

/** 附件是否超额：单文件上限 + 任务内数量上限。纯判定，抛错/文案由调用方。 */
export function isAttachmentOverLimit(size: number): boolean {
  return !Number.isFinite(size) || size > ATTACHMENT_MAX_BYTES
}