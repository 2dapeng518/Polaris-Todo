// 示例附件（0.49.0）：操作指引第 2 步的附件示例。一个小文本文件，让附件区
// 在首次启动与「载入示例」后都有东西可看。幂等：任务不存在或同名附件已存在
// 就直接返回；用户删掉示例附件后再载入示例，会重新补一个（载入示例本就是
// 「补缺」语义）。
import { addAttachmentData, listAttachments } from './attachments'
import { getTask } from './db'
import type { Locale } from '../shared/i18n'

const SAMPLE_ATTACHMENT_TASK_ID = 'guide-step-2'

export function ensureSampleAttachments(locale: Locale): void {
  if (!getTask(SAMPLE_ATTACHMENT_TASK_ID)) return
  const en = locale === 'en'
  const fileName = en ? 'sample-attachment.txt' : '示例附件.txt'
  if (listAttachments(SAMPLE_ATTACHMENT_TASK_ID).some((item) => item.fileName === fileName)) {
    return
  }
  const text = en
    ? 'This is the sample attachment for Step 2.\nDrop your own files into the details pane, or paste a screenshot.\n'
    : '这是第 2 步的示例附件。\n你可以把自己的文件拖进详情面板，或者直接粘贴一张截图。\n'
  const bytes = new TextEncoder().encode(text)
  addAttachmentData({
    taskId: SAMPLE_ATTACHMENT_TASK_ID,
    fileName,
    mimeType: 'text/plain',
    data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  })
}
