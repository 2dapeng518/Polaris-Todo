// 备注正文的存储格式：纯文本旧数据与富文本 HTML 共存。
// - 旧备注没有标签，展示时转成安全的 <br> 文本；
// - 用户在富文本编辑器里编辑后，notes 列存消毒后的 HTML；
// - CSV 导出等纯文本出口用 notesToPlainText 去掉标签。
// 这里只做字符串处理，不依赖 DOM：主进程 / Node 断言也能直接跑。

const RICH_NOTES_RE =
  /<(?:p|div|br|strong|b|em|i|u|s|strike|del|mark|h[1-6]|ul|ol|li|blockquote|pre|code|a|font)\b/i

/** 粗判一段备注是否已经是富文本 HTML（旧数据是纯文本，不能误当标签渲染）。 */
export function isRichNotes(value: string): boolean {
  return RICH_NOTES_RE.test(value)
}

export function escapeNotesText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 纯文本 → 编辑器可读的 HTML；保留换行与空格（编辑器配合 pre-wrap）。 */
export function notesTextToHtml(value: string): string {
  return escapeNotesText(value).replace(/\r\n?/g, '\n').replace(/\n/g, '<br>')
}

/** 备注 → 展示用 HTML（未消毒；渲染层必须再过 DOMPurify）。 */
export function notesToHtml(value: string): string {
  return isRichNotes(value) ? value : notesTextToHtml(value)
}

const BLOCK_END_RE = /<\/(?:p|div|li|h[1-6]|blockquote|pre|tr)>/gi
const BR_RE = /<br\s*\/?>/gi
const TAG_RE = /<!--[\s\S]*?-->|<[^>]*>/g

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#(?:39|x27);/gi, "'")
}

/** 备注 → 纯文本（CSV / 日志 / 任何不该出现标签的出口）。 */
export function notesToPlainText(value: string): string {
  if (!value || !isRichNotes(value)) return value
  return decodeEntities(
    value
      .replace(BR_RE, '\n')
      .replace(BLOCK_END_RE, '\n')
      .replace(/<li\b[^>]*>/gi, '• ')
      .replace(TAG_RE, '')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}