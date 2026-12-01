import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import {
  Bold,
  Braces,
  Code2,
  Heading2,
  Highlighter,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Maximize2,
  Minimize2,
  Paperclip,
  Strikethrough,
  TextQuote,
  Underline
} from '../Icon'
import { escapeNotesText, notesTextToHtml } from '@shared/notesFormat'
import { notesToSafeHtml, sanitizeNotesHtml } from '../../lib/notesHtml'
import { useFocusTrap } from '../../lib/useFocusTrap'
import { useT } from '../../stores/useLocaleStore'

type NotesEditorProps = {
  value: string
  onChange: (html: string) => void
  onBlur: () => void
  onCompositionStart: () => void
  onCompositionEnd: () => void
  onAttach: () => void
  /** 沉浸书写：整窗放大版编辑器，同一个 value/onChange，退出时回到详情栏。 */
  immersive?: boolean
  onImmersive?: () => void
  onExitImmersive?: () => void
}

function normalizeLinkUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
  try {
    const url = new URL(candidate)
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

function ToolButton({
  tool,
  label,
  onPress,
  children
}: {
  tool: string
  label: string
  onPress: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className="notes-tool-btn"
      data-notes-tool={tool}
      title={label}
      aria-label={label}
      // 按住按钮不抢编辑器焦点，execCommand 才能作用在当前选区上。
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
    >
      {children}
    </button>
  )
}

// 正文富文本编辑器：contentEditable + 工具栏。存储仍是 notes 字符串（消毒后 HTML），
// 旧纯文本备注会在展示时转成安全的 <br> 文本，不改数据库结构。
export function NotesEditor({
  value,
  onChange,
  onBlur,
  onCompositionStart,
  onCompositionEnd,
  onAttach,
  immersive = false,
  onImmersive,
  onExitImmersive
}: NotesEditorProps) {
  const t = useT()
  const editorRef = useRef<HTMLDivElement | null>(null)
  const immersiveRef = useRef<HTMLDivElement | null>(null)
  const linkInputRef = useRef<HTMLInputElement | null>(null)
  const savedRangeRef = useRef<Range | null>(null)
  const composingRef = useRef(false)
  // 最近一次由编辑器发出 / 从外部读入的值：输入时父组件回传同一个值，
  // 不能因此重设 innerHTML，否则光标会跳回开头。
  const lastValueRef = useRef('')
  // 内联 / 沉浸切换时 contentEditable 节点会换一个；值没变也要把新节点填上。
  const lastEditorNodeRef = useRef<HTMLDivElement | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkValue, setLinkValue] = useState('')

  useFocusTrap(immersiveRef, immersive, editorRef)

  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    const nodeChanged = lastEditorNodeRef.current !== el
    lastEditorNodeRef.current = el
    // 同一个节点且值没变：这是用户正在输入，绝不重设 innerHTML（会跳光标）。
    if (!nodeChanged && lastValueRef.current === value) return
    const html = notesToSafeHtml(value)
    lastValueRef.current = value
    if (el.innerHTML !== html) el.innerHTML = html
  }, [value, immersive])

  // 沉浸模式是模态层：Esc 先收链接输入，再退沉浸；捕获阶段拦下，
  // 别让 TaskDetail 的 window 监听顺手把整个详情栏也关掉。
  useEffect(() => {
    if (!immersive) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (linkOpen) {
        setLinkOpen(false)
        return
      }
      onExitImmersive?.()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [immersive, linkOpen, onExitImmersive])

  useEffect(() => {
    if (!linkOpen) return
    requestAnimationFrame(() => linkInputRef.current?.focus())
  }, [linkOpen])

  useEffect(() => {
    if (!linkOpen) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.notes-link-popover')) return
      if (target?.closest('[data-notes-tool="link"]')) return
      setLinkOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [linkOpen])

  const emit = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    const hasStructure = Boolean(
      el.querySelector('li, pre, blockquote, code, a, mark, strong, b, em, i, u, s, h1, h2, h3')
    )
    const hasText = Boolean(el.textContent?.trim())
    const html = sanitizeNotesHtml(el.innerHTML)
    const next = !hasText && !hasStructure ? '' : html
    if (next === lastValueRef.current) return
    lastValueRef.current = next
    onChange(next)
  }, [onChange])

  const runCommand = useCallback(
    (command: string, argument?: string) => {
      const el = editorRef.current
      if (!el) return
      setLinkOpen(false)
      el.focus()
      try {
        document.execCommand(command, false, argument)
      } catch {
        return
      }
      emit()
    },
    [emit]
  )

  const wrapSelection = useCallback(
    (tag: 'mark' | 'code') => {
      const el = editorRef.current
      const selection = window.getSelection()
      if (!el || !selection || selection.rangeCount === 0 || selection.isCollapsed) return
      const range = selection.getRangeAt(0)
      if (!el.contains(range.commonAncestorContainer)) return
      const wrapper = document.createElement(tag)
      try {
        wrapper.appendChild(range.extractContents())
        range.insertNode(wrapper)
      } catch {
        return
      }
      selection.removeAllRanges()
      const next = document.createRange()
      next.selectNodeContents(wrapper)
      selection.addRange(next)
      setLinkOpen(false)
      emit()
    },
    [emit]
  )

  const toggleBlock = useCallback(
    (tag: 'pre' | 'blockquote') => {
      const current = (document.queryCommandValue('formatBlock') || '').replace(/[<>]/g, '').toLowerCase()
      runCommand('formatBlock', current === tag ? '<p>' : `<${tag}>`)
    },
    [runCommand]
  )

  const cycleHeading = useCallback(() => {
    const current = (document.queryCommandValue('formatBlock') || '').replace(/[<>]/g, '').toLowerCase()
    const next = current === 'h2' ? '<h3>' : current === 'h3' ? '<p>' : '<h2>'
    runCommand('formatBlock', next)
  }, [runCommand])

  const insertChecklist = useCallback(() => {
    const item = escapeNotesText(t('detail.notesTool.checklistItem'))
    runCommand(
      'insertHTML',
      `<ul data-checklist="true"><li data-checked="false">${item}</li></ul>`
    )
  }, [runCommand, t])

  const openLink = useCallback(() => {
    if (linkOpen) {
      setLinkOpen(false)
      editorRef.current?.focus()
      return
    }
    const selection = window.getSelection()
    savedRangeRef.current =
      selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null
    setLinkValue('')
    setLinkOpen(true)
  }, [linkOpen])

  const commitLink = useCallback(() => {
    const url = normalizeLinkUrl(linkValue)
    if (!url) {
      linkInputRef.current?.focus()
      return
    }
    const el = editorRef.current
    if (!el) return
    el.focus()
    const selection = window.getSelection()
    const saved = savedRangeRef.current
    if (saved && el.contains(saved.commonAncestorContainer)) {
      selection?.removeAllRanges()
      selection?.addRange(saved)
    }
    try {
      if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
        document.execCommand('createLink', false, url)
      } else {
        document.execCommand(
          'insertHTML',
          false,
          `<a href="${escapeNotesText(url)}">${escapeNotesText(url)}</a>`
        )
      }
    } catch {
      return
    }
    savedRangeRef.current = null
    setLinkOpen(false)
    setLinkValue('')
    emit()
  }, [emit, linkValue])

  const onPaste = (event: ReactClipboardEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const safeHtml = sanitizeNotesHtml(event.clipboardData.getData('text/html'))
    const plain = event.clipboardData.getData('text/plain')
    try {
      if (safeHtml) document.execCommand('insertHTML', false, safeHtml)
      else if (plain) document.execCommand('insertHTML', false, notesTextToHtml(plain))
    } catch {
      return
    }
    emit()
  }

  const onEditorClick = (event: ReactMouseEvent<HTMLDivElement>): void => {
    const target = event.target as HTMLElement | null
    const item = target?.closest<HTMLElement>('li[data-checked]')
    if (!item || !editorRef.current?.contains(item)) return
    const rect = item.getBoundingClientRect()
    if (event.clientX - rect.left > 26) return
    event.preventDefault()
    item.dataset.checked = item.dataset.checked === 'true' ? 'false' : 'true'
    emit()
  }

  const onEditorKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.nativeEvent.isComposing) return
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
    const key = event.key.toLowerCase()
    if (key !== 'b' && key !== 'i' && key !== 'u') return
    event.preventDefault()
    runCommand(key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline')
  }

  const content = (
    <>
      <div className="notes-toolbar" role="toolbar" aria-label={t('detail.notesToolbar')}>
        <ToolButton
          tool="immersive"
          label={
            immersive
              ? t('detail.notesTool.exitImmersive')
              : t('detail.notesTool.immersive')
          }
          onPress={() => (immersive ? onExitImmersive?.() : onImmersive?.())}
        >
          {immersive ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
        </ToolButton>
        <span className="notes-tool-sep" aria-hidden="true" />
        <ToolButton
          tool="code-block"
          label={t('detail.notesTool.codeBlock')}
          onPress={() => toggleBlock('pre')}
        >
          <Braces size={15} aria-hidden="true" />
        </ToolButton>
        <span className="notes-tool-sep" aria-hidden="true" />
        <ToolButton tool="heading" label={t('detail.notesTool.heading')} onPress={cycleHeading}>
          <Heading2 size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton tool="bold" label={t('detail.notesTool.bold')} onPress={() => runCommand('bold')}>
          <Bold size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton tool="italic" label={t('detail.notesTool.italic')} onPress={() => runCommand('italic')}>
          <Italic size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton
          tool="underline"
          label={t('detail.notesTool.underline')}
          onPress={() => runCommand('underline')}
        >
          <Underline size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton
          tool="strike"
          label={t('detail.notesTool.strike')}
          onPress={() => runCommand('strikeThrough')}
        >
          <Strikethrough size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton
          tool="highlight"
          label={t('detail.notesTool.highlight')}
          onPress={() => wrapSelection('mark')}
        >
          <Highlighter size={15} aria-hidden="true" />
        </ToolButton>
        <span className="notes-tool-sep" aria-hidden="true" />
        <ToolButton
          tool="checklist"
          label={t('detail.notesTool.checklist')}
          onPress={insertChecklist}
        >
          <ListChecks size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton
          tool="bullet-list"
          label={t('detail.notesTool.bulletList')}
          onPress={() => runCommand('insertUnorderedList')}
        >
          <List size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton
          tool="numbered-list"
          label={t('detail.notesTool.numberedList')}
          onPress={() => runCommand('insertOrderedList')}
        >
          <ListOrdered size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton
          tool="quote"
          label={t('detail.notesTool.quote')}
          onPress={() => toggleBlock('blockquote')}
        >
          <TextQuote size={15} aria-hidden="true" />
        </ToolButton>
        <span className="notes-tool-sep" aria-hidden="true" />
        <ToolButton tool="link" label={t('detail.notesTool.link')} onPress={openLink}>
          <Link2 size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton
          tool="inline-code"
          label={t('detail.notesTool.inlineCode')}
          onPress={() => wrapSelection('code')}
        >
          <Code2 size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton tool="attach" label={t('detail.notesTool.attach')} onPress={onAttach}>
          <Paperclip size={15} aria-hidden="true" />
        </ToolButton>
      </div>

      {linkOpen && (
        <div className="notes-link-popover" role="dialog" aria-label={t('detail.notesTool.linkPrompt')}>
          <input
            ref={linkInputRef}
            value={linkValue}
            placeholder={t('detail.notesTool.linkPrompt')}
            aria-label={t('detail.notesTool.linkPrompt')}
            onChange={(event) => setLinkValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'Enter') {
                event.preventDefault()
                commitLink()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                setLinkOpen(false)
                editorRef.current?.focus()
              }
            }}
          />
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={commitLink}
          >
            {t('detail.notesTool.linkAdd')}
          </button>
        </div>
      )}

      <div
        ref={editorRef}
        className={`detail-notes notes-editor${immersive ? ' notes-editor-immersive' : ''}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={t('detail.notesLabel')}
        spellCheck={false}
        onInput={() => {
          if (composingRef.current) return
          emit()
        }}
        onBlur={() => {
          emit()
          onBlur()
        }}
        onPaste={onPaste}
        onClick={onEditorClick}
        onKeyDown={onEditorKeyDown}
        onCompositionStart={() => {
          composingRef.current = true
          onCompositionStart()
        }}
        onCompositionEnd={() => {
          composingRef.current = false
          onCompositionEnd()
          emit()
        }}
      />
    </>
  )

  if (immersive) {
    return createPortal(
      <div
        className="notes-immersive"
        ref={immersiveRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('detail.notesImmersive')}
      >
        <div className="notes-immersive-drag" aria-hidden="true" />
        <div className="notes-immersive-head">
          <span>{t('detail.notesImmersive')}</span>
          <button
            type="button"
            className="notes-immersive-close"
            aria-label={t('detail.notesTool.exitImmersive')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onExitImmersive?.()}
          >
            <Minimize2 size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="notes-immersive-body">{content}</div>
      </div>,
      document.body
    )
  }

  return <div className="notes-editor-shell">{content}</div>
}