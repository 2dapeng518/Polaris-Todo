import DOMPurify from 'dompurify'
import { notesToHtml } from '@shared/notesFormat'

// 备注富文本的白名单：只允许编辑器自己会产出的结构。
// 不加 style/class/img/script/iframe 等，粘贴进来的富文本也会被削成纯结构。
const NOTES_SANITIZE_CONFIG = {
  ALLOWED_TAGS: [
    'p', 'div', 'br',
    'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'mark',
    'h1', 'h2', 'h3',
    'ul', 'ol', 'li',
    'blockquote', 'pre', 'code',
    'a'
  ],
  ALLOWED_ATTR: ['href', 'title', 'data-checklist', 'data-checked'],
  FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'select', 'button', 'img', 'video', 'audio', 'svg', 'math'],
  FORBID_ATTR: ['style', 'onerror', 'onload', 'onclick']
}

export function sanitizeNotesHtml(html: string): string {
  return DOMPurify.sanitize(html, NOTES_SANITIZE_CONFIG)
}

/** 备注列 → 可安全放进 contentEditable 的 HTML（旧纯文本会先转义成段落文本）。 */
export function notesToSafeHtml(value: string): string {
  return sanitizeNotesHtml(notesToHtml(value))
}