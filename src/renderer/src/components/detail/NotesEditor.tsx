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
  onExitImmersive?: () => void
  /** 内联态的格式工具栏是否展开：由标题下方属性行的「Aa」按钮控制，默认收起。 */
  toolbarOpen?: boolean
  /** 指针落到工具栏与正文之外时收起工具栏（Esc 由详情面板路由）。 */
  onToolbarDismiss?: () => void
}

// 浮动工具栏贴在正文区的哪一侧。
type ToolbarEdge = 'top' | 'bottom'

// 光标/选区相对正文顶缘的纵向位置。折叠在节点边界上时范围的矩形是空的，
// 逐级退到前一个兄弟节点、再退到所在元素，读它们的矩形；都读不到返回 null。
function caretOffsetTop(range: Range, boxTop: number): number | null {
  const rect = range.getBoundingClientRect()
  if (rect.height > 0 || rect.width > 0) return rect.top - boxTop
  const rects = range.getClientRects()
  if (rects.length > 0) return rects[0].top - boxTop
  const probe = document.createRange()
  const { endContainer, endOffset } = range
  const neighbor = endContainer.childNodes[endOffset > 0 ? endOffset - 1 : endOffset]
  if (neighbor) {
    // 光标在前一个节点之后：它的高度位置就是那个节点的底边。
    probe.selectNodeContents(neighbor)
    const probed = probe.getBoundingClientRect()
    if (probed.height > 0) return probed.bottom - boxTop
  }
  probe.selectNodeContents(endContainer)
  return probe.getBoundingClientRect().top - boxTop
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
// 内联态正文是一块撑满剩余高度的纸面：工具栏平时不占位置，点「Aa」才作为浮层
// 盖在正文的上缘或下缘；沉浸书写里工具栏照旧常驻钉底。
export function NotesEditor({
  value,
  onChange,
  onBlur,
  onCompositionStart,
  onCompositionEnd,
  onAttach,
  immersive = false,
  onExitImmersive,
  toolbarOpen = false,
  onToolbarDismiss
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
  const [toolbarEdge, setToolbarEdge] = useState<ToolbarEdge>('top')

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

  // 浮动工具栏开在光标/选区的另一侧：落在正文上半部就贴下缘，永远不盖住正在
  // 格式化的那段文字；读不到有效位置时贴上缘（紧跟属性行的「Aa」按钮）。
  useEffect(() => {
    if (!toolbarOpen || immersive) return
    const el = editorRef.current
    const selection = window.getSelection()
    let edge: ToolbarEdge = 'top'
    if (el && selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0)
      if (el.contains(range.commonAncestorContainer)) {
        const box = el.getBoundingClientRect()
        const offsetTop = caretOffsetTop(range, box.top)
        if (offsetTop !== null && offsetTop < box.height * 0.6) edge = 'bottom'
      }
    }
    setToolbarEdge(edge)
  }, [toolbarOpen, immersive])

  // 指针落到工具栏、链接条或「Aa」按钮之外（包括点回正文）就收起工具栏。
  // 这三个例外不能算外点，否则同一次按下会先收再开。
  useEffect(() => {
    if (!toolbarOpen || immersive) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('.notes-toolbar, .notes-link-popover, [data-notes-toolbar-toggle]')) return
      onToolbarDismiss?.()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [toolbarOpen, immersive, onToolbarDismiss])

  // 工具栏收起后链接条不该独自悬在正文上（它只能从工具栏的链接按钮打开）。
  // 只在 toolbarOpen 变化时收：沉浸态不受这个开关管。
  useEffect(() => {
    if (!toolbarOpen) setLinkOpen(false)
  }, [toolbarOpen])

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

  // 沉浸入口在属性行，附件入口在底部托盘：工具栏只留格式与插入类工具。
  const toolbar =
    immersive || toolbarOpen ? (
      <div className="notes-toolbar" role="toolbar" aria-label={t('detail.notesToolbar')}>
        <ToolButton tool="code-block" label={t('detail.notesTool.codeBlock')} onPress={() => toggleBlock('pre')}>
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
        <ToolButton tool="quote" label={t('detail.notesTool.quote')} onPress={() => toggleBlock('blockquote')}>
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
    ) : null

  const linkPopover = linkOpen ? (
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
  ) : null

  const editor = (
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
        {/* DOM 顺序是工具栏 → 链接条 → 正文；沉浸态用 order 把工具栏钉到底部。 */}
        <div className="notes-immersive-body">
          {toolbar}
          {linkPopover}
          {editor}
        </div>
      </div>,
      document.body
    )
  }

  // 内联态：工具栏与链接条装进同一个浮层容器。贴上缘时工具栏在上、链接条在
  // 下；贴下缘时整体倒过来，链接条仍然紧挨工具栏，不会盖到它。
  return (
    <>
      {(toolbar || linkPopover) && (
        <div className={`notes-float is-${toolbarEdge}`}>
          {toolbar}
          {linkPopover}
        </div>
      )}
      {editor}
    </>
  )
}
