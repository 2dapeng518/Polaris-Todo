// 示例附件（0.48.0）：示例集里的「附件」任务带一个真实的小文本文件，
// 让拖放/灯箱/体积展示在首次启动与「载入示例」后都有东西可看。
// 幂等：任务不存在或同名附件已存在就直接返回；真实用户删掉示例附件后
// 再次载入示例，会重新补一个（载入示例本就是「补缺」语义）。
import { addAttachmentData, listAttachments } from './attachments'
import { getTask } from './db'
import type { Locale } from '../shared/i18n'

const SAMPLE_ATTACHMENT_TASK_ID = 'sample-task-attachment'

export function ensureSampleAttachments(locale: Locale): void {
  if (!getTask(SAMPLE_ATTACHMENT_TASK_ID)) return
  const en = locale === 'en'
  const fileName = en ? 'sample-attachment.txt' : '示例附件.txt'
  if (listAttachments(SAMPLE_ATTACHMENT_TASK_ID).some((item) => item.fileName === fileName)) {
    return
  }
  const text = en
    ? 'This file ships with the Polaris sample data.\nDrop your own files, or paste a screenshot, into the details pane.\n'
    : '这个文件是 Polaris 示例数据自带的。\n你可以把自己的文件拖进详情面板，或直接粘贴截图。\n'
  const bytes = new TextEncoder().encode(text)
  addAttachmentData({
    taskId: SAMPLE_ATTACHMENT_TASK_ID,
    fileName,
    mimeType: 'text/plain',
    data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  })
}
