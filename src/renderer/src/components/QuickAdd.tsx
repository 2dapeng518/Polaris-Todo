import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  CalendarClock,
  CalendarDays,
  Check,
  FolderPlus,
  Moon,
  Sun,
  Tag,
  X
} from './Icon'
import { PRIORITIES, PriorityFlag } from './PriorityFlag'
import {
  QUICK_ADD_TITLE_MAX,
  dismissKeys,
  formatParsedDue,
  formatQuickAddDueToken,
  parseQuickAdd,
  pruneDismissed,
  type ParseChip
} from '@shared/quickAddParse'
import { useTaskStore } from '../stores/useTaskStore'
import { useLocale, useT } from '../stores/useLocaleStore'
import { addDays, addMonths } from 'date-fns'
import { isTodayOrOverdue, isUpcoming, todayAt, tomorrowAt } from '../lib/dates'
import { useAnchoredPopover } from '../lib/useAnchoredPopover'
import { quickDuePreset } from './detail/presets'
import { DateTimePicker } from './DateTimePicker'
import type { MessageKey } from '@shared/i18n'

type QuickAddProps = {
  inputRef: RefObject<HTMLInputElement | null>
}

type Note = { text: string; kind: 'ok' | 'error' }

/** 输入行下方工具条打开的字段弹层。 */
type Panel = 'due' | 'priority' | 'tags' | 'move'

// TaskView unmounts QuickAdd in the completed view. The draft must survive that,
// including the tag selection and the new-tag draft from the toolbar panel.
let draftCache: {
  raw: string
  dismissed: ReadonlyMap<string, number>
  pendingTagIds: string[]
  tagDraft: string
} = {
  raw: '',
  dismissed: new Map(),
  pendingTagIds: [],
  tagDraft: ''
}

// One clock source for the preview and the submit. Reading it in two places
// with two rules is how a chip ends up promising a date the task never gets.
const readNow = (): Date => {
  const injected = window.__polarisParseNow
  if (injected) {
    const injectedDate = new Date(injected)
    if (!Number.isNaN(injectedDate.getTime())) return injectedDate
  }
  return new Date()
}

// 解析条与提交回执是卡片下方的绝对定位状态层，只做透明度进出。它们按设计
// 占住 composer 与任务列表之间预留的 44px（30px 层高 + 14px 呼吸），绝不能
// 参与正常流做高度动画：一旦高度变化，列表会跟着上下来回跳，回执文字还会
// 在解析条收起的同一帧里被顶走（用户报障的 UI 抖动）。
const SHELF_MOTION = {
  initial: { opacity: 0, y: -3 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -3 },
  transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const }
}

export function QuickAdd({ inputRef }: QuickAddProps) {
  const t = useT()
  const locale = useLocale()
  const [raw, setRaw] = useState(draftCache.raw)
  const [parseText, setParseText] = useState(draftCache.raw)
  const [dismissed, setDismissed] = useState<ReadonlyMap<string, number>>(draftCache.dismissed)
  const [nowTick, setNowTick] = useState(0)
  const [note, setNote] = useState<Note | null>(null)
  const [animating, setAnimating] = useState(false)
  const [status, setStatus] = useState('')

  const composingRef = useRef(false)
  const compositionEndAtRef = useRef(0)
  const chipsRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const signatureRef = useRef<string | null>(null)
  const forcedAtRef = useRef(0)
  const restoreTextRef = useRef<string | null>(null)
  // 草稿代次：异步建标签返回时，只有草稿还是发起时那一份才允许贴/清。
  const draftEpochRef = useRef(0)

  // 输入行下的工具条：日期 / 优先级 / 标签 / 移动到各开自己的弹层。除标签外
  // 一律写成解析器能回认的 token；标签没有文本语法，走待提交状态。
  const [panel, setPanel] = useState<Panel | null>(null)
  const [pendingTagIds, setPendingTagIds] = useState<string[]>(draftCache.pendingTagIds)
  const [tagDraft, setTagDraft] = useState(draftCache.tagDraft)
  const latestRef = useRef({ raw, dismissed, pendingTagIds, tagDraft })
  latestRef.current = { raw, dismissed, pendingTagIds, tagDraft }
  const [draftDue, setDraftDue] = useState<string | null>(null)
  const [fallbackDue, setFallbackDue] = useState(() => quickDuePreset(t).value)
  const panelAnchorRef = useRef<HTMLButtonElement | null>(null)

  const addTask = useTaskStore((state) => state.addTask)
  const view = useTaskStore((state) => state.view)
  const projectFilter = useTaskStore((state) => state.projectFilter)
  const projects = useTaskStore((state) => state.projects)
  const tags = useTaskStore((state) => state.tags)
  const createTag = useTaskStore((state) => state.createTag)

  const now = useMemo(readNow, [nowTick])

  const parse = useMemo(
    () => parseQuickAdd(parseText, { now, projects, dismissed, locale }),
    [parseText, now, projects, dismissed, locale]
  )

  const parseRef = useRef(parse)
  parseRef.current = parse

  // 四个字段弹层共用一套锚定 / 外点 / 滚动收起逻辑（与详情弹层、主题菜单同源）。
  const closePanel = useCallback(() => setPanel(null), [])
  // 标签「保存」与右上角 × 收起后把焦点还给主输入框，用户可以接着写任务；
  // 否则面板卸载后焦点落回 body，键盘流会断一拍。
  const closePanelAndFocusInput = useCallback(() => {
    setPanel(null)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [inputRef])
  const { place: panelPlace, popoverRef } = useAnchoredPopover({
    active: panel !== null,
    anchorRef: panelAnchorRef,
    width: panel === 'due' ? 280 : 220,
    minTop: 56,
    estimatedHeight: panel === 'due' ? 500 : 240,
    outsideIgnoreSelector: '[data-qa-panel-trigger]',
    onDismiss: closePanel,
    resetKey: panel
  })

  // 打开时把焦点落在弹层里：日期面板落在月历漫游格，其余落在第一个可用项。
  useEffect(() => {
    if (!panel) return
    const timer = window.setTimeout(() => {
      const root = popoverRef.current
      const target =
        panel === 'due'
          ? root?.querySelector<HTMLElement>('.dp-day[tabindex="0"], .dp-today, input')
          : panel === 'tags'
            ? root?.querySelector<HTMLElement>('.qa-tag-input')
            : root?.querySelector<HTMLElement>('button:not(:disabled)')
      target?.focus()
    }, 30)
    return () => window.clearTimeout(timer)
  }, [panel, popoverRef])

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick((tick) => tick + 1), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => () => {
    draftCache = latestRef.current
  }, [])

  // A new draft always wins over the previous receipt — except when the text
  // came back from a failed submit, which must keep its error visible.
  useEffect(() => {
    if (restoreTextRef.current === parseText) {
      restoreTextRef.current = null
      return
    }
    setNote(null)
  }, [parseText])

  useEffect(() => {
    if (!note) return
    const timer = window.setTimeout(() => setNote(null), 4000)
    return () => window.clearTimeout(timer)
  }, [note])

  // Belt and braces: if the animation callback never fires (reduced motion,
  // interrupted exit) the strip must still become focusable.
  useEffect(() => {
    if (!animating) return
    const timer = window.setTimeout(() => setAnimating(false), 260)
    return () => window.clearTimeout(timer)
  }, [animating])

  // Announce only semantic changes, debounced, and never mid-composition. The
  // title is deliberately absent: repeating an unchanged date on every keystroke
  // would drown a screen-reader user.
  useEffect(() => {
    if (composingRef.current) return
    let timer = 0
    const attempt = (): void => {
      if (composingRef.current) return
      if (signatureRef.current === parse.signature) return
      // A blocked Enter or a submit receipt holds the floor. Retry when the
      // hold expires rather than dropping the announcement outright.
      const held = 1200 - (performance.now() - forcedAtRef.current)
      if (held > 0) {
        timer = window.setTimeout(attempt, held)
        return
      }
      signatureRef.current = parse.signature
      setStatus(parse.announcement)
    }
    timer = window.setTimeout(attempt, 500)
    return () => window.clearTimeout(timer)
  }, [parse.signature, parse.announcement])

  // Clearing first guarantees the live region actually changes even when the
  // same message repeats — a blocked Enter must always be audible.
  const announce = (text: string): void => {
    forcedAtRef.current = performance.now()
    setStatus('')
    window.setTimeout(() => setStatus(text), 30)
  }

  const imeActive = (event: KeyboardEvent): boolean =>
    event.nativeEvent.isComposing ||
    event.keyCode === 229 ||
    composingRef.current ||
    performance.now() - compositionEndAtRef.current < 30

  const clearDraft = (): void => {
    draftEpochRef.current += 1
    setRaw('')
    setParseText('')
    setDismissed(new Map())
    setNote(null)
    setPanel(null)
    setPendingTagIds([])
    setTagDraft('')
    draftCache = { raw: '', dismissed: new Map(), pendingTagIds: [], tagDraft: '' }
  }

  const commitText = (next: string, caret: number): void => {
    setRaw(next)
    setParseText(next)
    setDismissed((prev) => pruneDismissed(next, prev))
    setNote(null)
    setPanel(null)
    requestAnimationFrame(() => {
      const node = inputRef.current
      if (!node) return
      node.focus()
      node.setSelectionRange(caret, caret)
    })
  }

  // 所有字段都走文本 token：已有同类 chip 就原地替换它的 spans（片段一定落在
  // 解析器认得的头/尾位置，换完仍然可解析）；否则追加到输入末尾，光标停在
  // token 之前，用户接着打字不会把标记挤到句子中间。
  const writeToken = (token: string, chipId: 'due' | 'priority' | 'project'): void => {
    const element = inputRef.current
    const current = element?.value ?? raw
    // 点击按钮可能紧跟一次 IME 结束，闭包里的 parse 可能落后一帧：用当前文本重算。
    const fresh = parseQuickAdd(current, { now: readNow(), projects, dismissed, locale })
    const chip = fresh.chips.find((entry) => entry.id === chipId)
    if (chip && chip.spans.length > 0) {
      const start = Math.min(...chip.spans.map((span) => span.start))
      const end = Math.max(...chip.spans.map((span) => span.end))
      commitText(`${current.slice(0, start)}${token}${current.slice(end)}`, start)
      return
    }
    const trimmed = current.trimEnd()
    commitText(trimmed.length === 0 ? token : `${trimmed} ${token}`, trimmed.length)
  }

  const removeToken = (
    chipId: 'due' | 'priority' | 'project',
    options?: { keepPanelOpen?: boolean }
  ): void => {
    const element = inputRef.current
    const current = element?.value ?? raw
    const fresh = parseQuickAdd(current, { now: readNow(), projects, dismissed, locale })
    const chip = fresh.chips.find((entry) => entry.id === chipId)
    if (!chip || chip.spans.length === 0) return
    const start = Math.min(...chip.spans.map((span) => span.start))
    const end = Math.max(...chip.spans.map((span) => span.end))
    const next = `${current.slice(0, start)}${current.slice(end)}`.trim()
    if (options?.keepPanelOpen) {
      // 只更新文本与解析态，不收面板：日期选择器的「清除」还要继续挑日子。
      setRaw(next)
      setParseText(next)
      setDismissed((prev) => pruneDismissed(next, prev))
      setNote(null)
      return
    }
    commitText(next, Math.min(start, next.length))
  }

  const applyDue = (iso: string): void => {
    const token = formatQuickAddDueToken(iso, locale)
    if (!token) return
    writeToken(token, 'due')
  }

  // 优先级与项目同样落成 token：!高 / !中 / !低 与 #项目名；「无」= 删掉该片段。
  const applyPriority = (value: number): void => {
    if (value === 0) {
      // 没有优先级片段时也要收面板，不能点了「无」毫无反应。
      setPanel(null)
      removeToken('priority')
      return
    }
    const word =
      locale === 'en'
        ? value === 3
          ? 'high'
          : value === 2
            ? 'medium'
            : 'low'
        : value === 3
          ? '高'
          : value === 2
            ? '中'
            : '低'
    writeToken(`!${word}`, 'priority')
  }

  const applyProject = (projectId: string | null): void => {
    if (!projectId) {
      removeToken('project')
      return
    }
    const project = projects.find((entry) => entry.id === projectId)
    // 解析器的项目 token 不接受空格（「#Side Project」只能匹配到「#Side」）。
    if (!project || /\s/.test(project.name)) return
    writeToken(`#${project.name}`, 'project')
  }

  const togglePanel = (kind: Panel, event: MouseEvent<HTMLButtonElement>): void => {
    if (panel === kind) {
      setPanel(null)
      return
    }
    // 浮层按点击的那个图标锚定：hook 在打开时读一次矩形。
    panelAnchorRef.current = event.currentTarget
    if (kind === 'due') {
      setDraftDue(parse.dueAt ?? null)
      setFallbackDue(quickDuePreset(t).value)
    }
    setPanel(kind)
  }

  const toggleTag = (id: string): void => {
    setPendingTagIds((prev) =>
      prev.includes(id) ? prev.filter((tagId) => tagId !== id) : [...prev, id]
    )
  }

  // 标签面板的新建行：标签没有文本 token 语法，走「先建实体、再贴草稿」。
  // 重名时 store/DB 复用已有标签，不会建出重复行；失败时保留草稿供重试。
  const commitTagDraft = async (): Promise<void> => {
    const name = tagDraft.trim()
    if (!name) return
    const epoch = draftEpochRef.current
    try {
      const tag = await createTag(name)
      // 返回时草稿已被提交/清空：这条标签属于上一份草稿，不能再贴到
      // 下一条任务上，也不能清掉用户正在输入的新标签名。
      if (draftEpochRef.current !== epoch) return
      setPendingTagIds((ids) => (ids.includes(tag.id) ? ids : [...ids, tag.id]))
      setTagDraft((current) => (current.trim() === name ? '' : current))
      // 保存即完成创建：标签已建库并贴到草稿，面板收起，不再需要底部的「完成」。
      closePanelAndFocusInput()
    } catch (error) {
      console.error('Failed to create tag:', error)
    }
  }

  const onPanelKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    // 输入框里的方向键归光标/输入法；面板的按钮循环只在按钮上生效。
    if (event.nativeEvent.isComposing) return
    const target = event.target as HTMLElement | null
    if (target?.closest('input, textarea, [contenteditable="true"]')) return
    event.preventDefault()
    const items = Array.from(
      popoverRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []
    )
    if (items.length === 0) return
    const index = items.indexOf(document.activeElement as HTMLElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(index + step + items.length) % items.length]?.focus()
  }

  // 选择器里的图标快捷行：今天 / 明天 / 下周 / 下月——保留草稿的时分，只移动
  // 日期（下月按 date-fns 的月末钳制，1月31日 +1月 = 2月28/29日）。
  // 点一下只回填草稿，仍然要点「确定」才写进输入框。
  const quickPicks = useMemo(() => {
    const base = new Date(draftDue ?? fallbackDue)
    const date = new Date(now)
    date.setHours(base.getHours(), base.getMinutes(), 0, 0)
    return [
      { value: date.toISOString(), icon: Sun, label: t('dates.today') },
      { value: addDays(date, 1).toISOString(), icon: Moon, label: t('dates.tomorrow') },
      { value: addDays(date, 7).toISOString(), icon: CalendarClock, label: t('quickAdd.nextWeek') },
      { value: addMonths(date, 1).toISOString(), icon: CalendarDays, label: t('quickAdd.nextMonth') }
    ].map((pick) => ({
      ...pick,
      title: formatParsedDue(pick.value, true, now, locale)
    }))
  }, [draftDue, fallbackDue, now, locale, t])

  // 「清除」= 取消选择器里的草稿日期 + 删掉文本里已解析的日期片段，但**保持面板
  // 打开**，方便继续挑另一个日子。只删文本或只清草稿都会留下「面板关了但日期
  // 还在」的错觉；清完焦点落回日期网格，键盘也能接着选。
  const clearDue = (): void => {
    setDraftDue(null)
    removeToken('due', { keepPanelOpen: true })
    requestAnimationFrame(() => {
      const grid = popoverRef.current?.querySelector<HTMLElement>(
        '.dp-grid [data-popover-focus="true"]'
      )
      grid?.focus()
    })
  }


  const defaultDue = (): string | null =>
    view === 'today' ? todayAt(23, 59) : view === 'upcoming' ? tomorrowAt(9, 0) : null

  const submit = async (): Promise<void> => {
    // The DOM is the source of truth: this sidesteps React batching and the
    // native-setter path the smoke test uses.
    const submitted = inputRef.current?.value ?? raw
    if (!submitted.trim()) return

    const freshNow = readNow()
    // Keep the dismissals the user made: a chip they cancelled must stay
    // cancelled in the task that gets written.
    const activeDismissed = dismissed
    const activeTagIds = pendingTagIds
    const parsed = parseQuickAdd(submitted, { now: freshNow, projects, dismissed: activeDismissed, locale })

    if (parsed.emptyTitle || parsed.tooLong) {
      announce(
        parsed.emptyTitle
          ? t('quickAdd.notAddedEmpty')
          : t('quickAdd.notAddedLong', { max: QUICK_ADD_TITLE_MAX })
      )
      return
    }

    // Clear before awaiting, so a second task typed during the IPC round trip
    // is never swallowed.
    clearDraft()
    setNowTick((tick) => tick + 1)

    const dueAt = parsed.dueAt ?? defaultDue()
    const projectId = parsed.projectId ?? projectFilter

    try {
      await addTask(
        parsed.title,
        dueAt,
        projectId,
        parsed.priority,
        { startAt: parsed.startAt, endAt: parsed.endAt },
        activeTagIds
      )
      inputRef.current?.focus()

      // View-default hours are invented too, so they are never shown.
      const showTime = parsed.dueAt ? parsed.timeExplicit : false
      let text =
        t('quickAdd.added') +
        (dueAt ? ` · ${formatParsedDue(dueAt, showTime, freshNow, locale, parsed.endAt)}` : '')
      const inView =
        view === 'today' ? isTodayOrOverdue(dueAt) : view === 'upcoming' ? isUpcoming(dueAt) : true
      const inProject = projectFilter === null || projectId === projectFilter
      if (!inProject) {
        const name = projects.find((project) => project.id === projectId)?.name ?? t('quickAdd.otherProject')
        text += ` · ${t('quickAdd.inProject', { name })}`
      } else if (!inView) {
        const where = isTodayOrOverdue(dueAt)
          ? t('nav.view.today')
          : isUpcoming(dueAt)
            ? t('nav.view.upcoming')
            : t('nav.view.all')
        text += ` · ${t('quickAdd.inView', { where })}`
      }
      setNote({ kind: 'ok', text })
      announce(text)
    } catch (error) {
      console.error('Failed to add task:', error)
      // Roll back to the original text, not the parsed title, and keep both the
      // dismissals and the error receipt.
      restoreTextRef.current = submitted
      setRaw(submitted)
      setParseText(submitted)
      setDismissed(activeDismissed)
      setPendingTagIds(activeTagIds)
      setNote({ kind: 'error', text: t('quickAdd.addFailed') })
      announce(t('quickAdd.addFailed'))
    }
  }

  const focusAfterDismiss = (index: number): void => {
    window.setTimeout(() => {
      // AnimatePresence keeps the exiting strip's buttons in the DOM, so a
      // query would find a node that is about to unmount and strand focus on
      // <body>. Trust the live parse instead.
      if (parseRef.current.chips.length === 0) {
        toggleRef.current?.focus()
        return
      }
      const buttons = chipsRef.current?.querySelectorAll<HTMLButtonElement>('.qa-chip')
      if (buttons && buttons.length) buttons[Math.min(index, buttons.length - 1)].focus()
      else toggleRef.current?.focus()
    }, 0)
  }

  const dismissChip = (chip: ParseChip, index: number, keyboard: boolean): void => {
    if (composingRef.current) return
    // A click landing on the exiting snapshot must not act on a stale chip.
    if (!parseRef.current.chips.some((live) => live.id === chip.id)) return
    const next = dismissKeys(chip.tokenKeys, dismissed, parse.candidateCounts)
    const after = parseQuickAdd(parseText, { now, projects, dismissed: next })
    setDismissed(next)
    announce(t('quickAdd.keptAsText', { title: after.title }))
    if (keyboard) {
      // Never bounce focus back to the input: Tab → Enter would then submit the
      // exact opposite of what the chip said.
      focusAfterDismiss(index)
    } else {
      inputRef.current?.focus()
      const caret = chip.spans[0]?.start ?? 0
      inputRef.current?.setSelectionRange(caret, caret)
    }
  }

  const onChipClick = (chip: ParseChip, index: number) => (event: MouseEvent<HTMLButtonElement>) => {
    dismissChip(chip, index, event.detail === 0)
  }

  const onChipKeyDown = (chip: ParseChip, index: number) => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Backspace' && event.key !== 'Delete') return
    event.preventDefault()
    dismissChip(chip, index, true)
  }

  const keepAsText = (): void => {
    const keys = parse.chips.flatMap((chip) => chip.tokenKeys)
    const next = dismissKeys(keys, dismissed, parse.candidateCounts)
    const after = parseQuickAdd(parseText, { now, projects, dismissed: next })
    setDismissed(next)
    announce(t('quickAdd.keptAsText', { title: after.title }))
    inputRef.current?.focus()
  }

  const restoreParse = (): void => {
    setDismissed(new Map())
    inputRef.current?.focus()
  }

  const onShellKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (imeActive(event)) return
    if (event.key !== 'Escape') return
    // TaskDetail listens on window and preventDefaults; without this, Esc on a
    // chip would close the inspector instead of clearing the draft.
    event.preventDefault()
    event.stopPropagation()
    // 浮层先收：Esc 只关一层，焦点回到触发它的图标。
    if (panel) {
      setPanel(null)
      requestAnimationFrame(() => panelAnchorRef.current?.focus())
      return
    }
    clearDraft()
    inputRef.current?.blur()
  }

  const blocked = parse.emptyTitle || parse.tooLong
  const hasDueChip = parse.chips.some((chip) => chip.id === 'due')
  const showStrip = !note && (parse.chips.length + parse.notices.length > 0 || blocked)
  const lead = parse.chips.length > 0 ? t('quickAdd.parsed') : t('quickAdd.notParsed')
  const projectColor = (id: string | null): string =>
    projects.find((project) => project.id === id)?.color ?? 'var(--text-tertiary)'

  const titleHint = parse.emptyTitle
    ? t('quickAdd.needTitle')
    : parse.tooLong
      ? t('quickAdd.tooLongHint', { max: QUICK_ADD_TITLE_MAX })
      : null

  return (
    <div className="quick-add-shell" onKeyDown={onShellKeyDown}>
      <div className="quick-add">
        <div className="quick-add-row">
        <input
          ref={inputRef}
          value={raw}
          onChange={(event) => {
            const value = event.target.value
            setRaw(value)
            if (composingRef.current) return
            setParseText(value)
            setDismissed((prev) => pruneDismissed(value, prev))
          }}
          onCompositionStart={() => {
            composingRef.current = true
          }}
          onCompositionEnd={(event) => {
            composingRef.current = false
            compositionEndAtRef.current = performance.now()
            const value = event.currentTarget.value
            setParseText(value)
            setDismissed((prev) => pruneDismissed(value, prev))
          }}
          onKeyDown={(event) => {
            if (imeActive(event)) return
            if (event.key === 'Enter') {
              event.preventDefault()
              void submit()
            }
          }}
          onFocus={() => setNowTick((tick) => tick + 1)}
          onBlur={() => {
            // A compositionend lost to Alt+Tab must not wedge Enter forever.
            composingRef.current = false
          }}
          name="new-task"
          autoComplete="off"
          spellCheck={false}
          placeholder={t('quickAdd.placeholder')}
          aria-label={t('quickAdd.label')}
          aria-describedby="qa-hint"
          aria-invalid={blocked || undefined}
          aria-errormessage={blocked ? 'qa-error' : undefined}
        />
        {blocked && (
          <span className="quick-add-hint">{parse.emptyTitle ? t('quickAdd.needTitle') : t('quickAdd.tooLong')}</span>
        )}
        {!blocked && parse.chips.length > 0 && (
          <button ref={toggleRef} type="button" className="qa-toggle" onClick={keepAsText}>
            {t('quickAdd.keepAsText')}
          </button>
        )}
        {!blocked && parse.chips.length === 0 && dismissed.size > 0 && (
          <button ref={toggleRef} type="button" className="qa-toggle" onClick={restoreParse}>
            {t('quickAdd.restoreParse')}
          </button>
        )}
        </div>
        <div className="quick-add-toolbar">
          <button
            type="button"
            className="qa-icon-btn"
            data-qa-panel-trigger
            aria-label={t('quickAdd.dateTime')}
            aria-haspopup="dialog"
            aria-expanded={panel === 'due'}
            onClick={(event) => togglePanel('due', event)}
          >
            <CalendarDays size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="qa-icon-btn"
            data-qa-panel-trigger
            aria-label={t('detail.priority')}
            aria-haspopup="dialog"
            aria-expanded={panel === 'priority'}
            onClick={(event) => togglePanel('priority', event)}
          >
            <PriorityFlag priority={parse.priority} size={16} />
          </button>
          <button
            type="button"
            className="qa-icon-btn"
            data-qa-panel-trigger
            aria-label={
              pendingTagIds.length > 0
                ? `${t('detail.tags')} · ${pendingTagIds.length}`
                : t('detail.tags')
            }
            aria-haspopup="dialog"
            aria-expanded={panel === 'tags'}
            onClick={(event) => togglePanel('tags', event)}
          >
            <Tag size={16} aria-hidden="true" />
            {pendingTagIds.length > 0 && (
              <span className="qa-icon-count" aria-hidden="true">
                {pendingTagIds.length}
              </span>
            )}
          </button>
          <button
            type="button"
            className="qa-icon-btn"
            data-qa-panel-trigger
            aria-label={t('quickAdd.moveTo')}
            aria-haspopup="dialog"
            aria-expanded={panel === 'move'}
            onClick={(event) => togglePanel('move', event)}
          >
            <FolderPlus size={16} aria-hidden="true" />
          </button>
          <span className="quick-add-toolbar-spacer" aria-hidden="true" />
          <button
            type="button"
            className="quick-add-submit"
            disabled={blocked}
            onClick={() => void submit()}
          >
            {t('common.add')}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {showStrip && (
          <motion.div
            key="strip"
            className="quick-add-parse"
            {...SHELF_MOTION}
            style={{ overflow: 'clip', overflowClipMargin: '4px' }}
            inert={animating}
            onAnimationStart={() => setAnimating(true)}
            onAnimationComplete={() => setAnimating(false)}
          >
            <span className="qa-lead">{lead}</span>
            {titleHint ? (
              <span className="qa-empty">{titleHint}</span>
            ) : (
              <span className="qa-title">{parse.title}</span>
            )}
            <span className="qa-divider" aria-hidden="true" />
            <div className="qa-chips" role="group" aria-label={t('quickAdd.chipsAria')} ref={chipsRef}>
              {parse.chips.map((chip, index) => (
                <button
                  key={chip.id}
                  type="button"
                  className={`qa-chip${chip.past ? ' past' : ''}`}
                  title={`${chip.source}${chip.assumed ? ` · ${t('quickAdd.timeAssumed')}` : ''}`}
                  aria-label={chip.ariaLabel}
                  onClick={onChipClick(chip, index)}
                  onKeyDown={onChipKeyDown(chip, index)}
                >
                  {chip.id === 'due' && <CalendarDays size={12} aria-hidden="true" />}
                  {chip.id === 'project' && (
                    <span
                      className="meta-dot"
                      style={{ background: projectColor(parse.projectId) }}
                      aria-hidden="true"
                    />
                  )}
                  {chip.label}
                  <X size={11} aria-hidden="true" />
                </button>
              ))}
            </div>
            {parse.notices.map((notice) => (
              <span
                key={`${notice.kind}-${notice.name}`}
                className="qa-notice"
                title={notice.kind === 'miss' ? t('quickAdd.missHint') : undefined}
              >
                {notice.text}
              </span>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {note && (
          <motion.div
            key="note"
            className={`quick-add-note${note.kind === 'error' ? ' error' : ''}`}
            title={note.text}
            {...SHELF_MOTION}
            style={{ overflow: 'clip', overflowClipMargin: '4px' }}
          >
            {note.text}
          </motion.div>
        )}
      </AnimatePresence>

      {panel === 'due' && (
        <div
          ref={popoverRef}
          className="detail-popover qa-due-popover"
          style={{ top: panelPlace.top, left: panelPlace.left }}
          role="dialog"
          aria-label={t('quickAdd.dateTime')}
        >
          <div className="detail-popover-title">{t('quickAdd.dateTime')}</div>
          <div className="qa-due-quick" role="group" aria-label={t('quickAdd.duePresets')}>
            {quickPicks.map((pick) => {
              const PickIcon = pick.icon
              return (
                <button
                  key={pick.label}
                  type="button"
                  className="qa-quick-pick"
                  title={pick.title}
                  aria-label={pick.title}
                  aria-pressed={draftDue === pick.value}
                  onClick={() => setDraftDue(pick.value)}
                >
                  <PickIcon size={16} aria-hidden="true" />
                  <span className="qa-quick-label">{pick.label}</span>
                </button>
              )
            })}
          </div>
          <DateTimePicker
            value={draftDue}
            fallback={fallbackDue}
            label={t('quickAdd.dateTime')}
            onChange={(iso) => setDraftDue(iso)}
            onDone={() => applyDue(draftDue ?? fallbackDue)}
          />
          <div className="detail-popover-actions">
            <button
              type="button"
              className="detail-popover-action detail-popover-primary"
              onClick={() => applyDue(draftDue ?? fallbackDue)}
            >
              {t('common.confirm')}
            </button>
            <button
              type="button"
              className="detail-popover-action"
              // 只选了草稿日期（还没点确定）时也要能清除；只有「文本无日期且
              // 没点过任何日子」才禁用。
              disabled={!hasDueChip && !draftDue}
              onClick={clearDue}
            >
              {t('quickAdd.clearDue')}
            </button>
          </div>
        </div>
      )}

      {panel === 'priority' && (
        <div
          ref={popoverRef}
          className="detail-popover qa-field-menu"
          style={{ top: panelPlace.top, left: panelPlace.left }}
          role="dialog"
          aria-label={t('detail.priority')}
          onKeyDown={onPanelKeyDown}
        >
          <div className="qa-menu-label">{t('detail.priority')}</div>
          <div className="qa-flag-row" role="group" aria-label={t('detail.priority')}>
            {PRIORITIES.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={parse.priority === value}
                aria-label={t(`detail.priority.${value}` as MessageKey)}
                className="qa-flag"
                onClick={() => applyPriority(value)}
              >
                <PriorityFlag priority={value} size={16} />
              </button>
            ))}
          </div>
        </div>
      )}

      {panel === 'tags' && (
        <div
          ref={popoverRef}
          className="detail-popover qa-field-menu"
          style={{ top: panelPlace.top, left: panelPlace.left }}
          role="dialog"
          aria-label={t('detail.tags')}
          onKeyDown={onPanelKeyDown}
        >
          <div className="qa-menu-head">
            <div className="qa-menu-label">{t('detail.tags')}</div>
            <button
              type="button"
              className="qa-menu-close"
              aria-label={t('common.close')}
              title={t('common.close')}
              onClick={closePanelAndFocusInput}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <div className="qa-tag-create">
            <input
              className="qa-tag-input"
              value={tagDraft}
              maxLength={40}
              placeholder={t('quickAdd.newTagPlaceholder')}
              aria-label={t('quickAdd.newTagPlaceholder')}
              onChange={(event) => setTagDraft(event.target.value)}
              onKeyDown={(event) => {
                // keyCode 229 是输入法组合态的兜底（部分 IME 的 isComposing
                // 在 Enter 确认候选那一帧已经翻回 false）。
                if (event.nativeEvent.isComposing || event.keyCode === 229) return
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void commitTagDraft()
                } else if (event.key === 'Escape' && tagDraft) {
                  // 有草稿时 Esc 只清草稿；空草稿的 Esc 照旧交给弹层收起。
                  event.stopPropagation()
                  setTagDraft('')
                }
              }}
            />
            <button
              type="button"
              className="qa-tag-save"
              disabled={!tagDraft.trim()}
              onClick={() => void commitTagDraft()}
            >
              {t('common.save')}
            </button>
          </div>
          {tags.length === 0 && <div className="qa-menu-empty">{t('quickAdd.noTags')}</div>}
          {tags.map((tag) => {
            const checked = pendingTagIds.includes(tag.id)
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={checked}
                className="qa-menu-row"
                onClick={() => toggleTag(tag.id)}
              >
                <Tag size={14} aria-hidden="true" />
                <span className="qa-menu-text">{tag.name}</span>
                {checked && <Check size={14} className="qa-menu-check" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      )}

      {panel === 'move' && (
        <div
          ref={popoverRef}
          className="detail-popover qa-field-menu"
          style={{ top: panelPlace.top, left: panelPlace.left }}
          role="dialog"
          aria-label={t('quickAdd.moveTo')}
          onKeyDown={onPanelKeyDown}
        >
          <div className="qa-menu-label">{t('quickAdd.moveTo')}</div>
          <button
            type="button"
            className="qa-menu-row"
            disabled={parse.projectId === null}
            onClick={() => applyProject(null)}
          >
            <span className="qa-menu-text">{t('detail.noProject')}</span>
          </button>
          {projects.map((project) => {
            const spaced = /\s/.test(project.name)
            return (
              <button
                key={project.id}
                type="button"
                className="qa-menu-row"
                disabled={spaced}
                title={spaced ? t('quickAdd.projectSpaceHint') : project.name}
                onClick={() => applyProject(project.id)}
              >
                <span className="meta-dot" style={{ background: project.color }} aria-hidden="true" />
                <span className="qa-menu-text">{project.name}</span>
              </button>
            )
          })}
        </div>
      )}

      <p id="qa-hint" className="sr-only">
        {t('quickAdd.hint')}
      </p>
      {/* Always mounted: aria-errormessage must resolve even while the strip is
          animating in, inert, or replaced by a receipt. */}
      <p id="qa-error" className="sr-only">
        {titleHint ?? ''}
      </p>
      <p id="qa-status" className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {status}
      </p>
    </div>
  )
}