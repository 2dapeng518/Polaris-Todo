import { useRef } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'

// 长按进入多选（触摸屏与鼠标同一套）：按住 500ms 触发，移动超过 6px 取消。
// 触发后必须抑制随后的 click，否则松手会把行当成普通点击（打开详情）。
const LONG_PRESS_MS = 500
const MOVE_TOLERANCE_PX = 6

type LongPressHandlers = {
  onPointerDown: (event: ReactPointerEvent) => void
  onPointerMove: (event: ReactPointerEvent) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onPointerLeave: () => void
  /** onClick 开头调用：本次点击由长按产生时返回 true（调用方直接 return）。 */
  consumeClick: (event: ReactMouseEvent) => boolean
}

export function useLongPressSelect(onLongPress: () => void): LongPressHandlers {
  const timer = useRef<number | null>(null)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)

  const clear = (): void => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    origin.current = null
  }

  const onPointerDown = (event: ReactPointerEvent): void => {
    if (event.button !== 0) return
    clear()
    fired.current = false
    origin.current = { x: event.clientX, y: event.clientY }
    timer.current = window.setTimeout(() => {
      fired.current = true
      onLongPress()
    }, LONG_PRESS_MS)
  }

  const onPointerMove = (event: ReactPointerEvent): void => {
    const start = origin.current
    if (!start) return
    if (
      Math.abs(event.clientX - start.x) > MOVE_TOLERANCE_PX ||
      Math.abs(event.clientY - start.y) > MOVE_TOLERANCE_PX
    ) {
      clear()
    }
  }

  const consumeClick = (event: ReactMouseEvent): boolean => {
    if (!fired.current) return false
    fired.current = false
    event.preventDefault()
    event.stopPropagation()
    return true
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    consumeClick
  }
}
