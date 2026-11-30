import { useLayoutEffect, useRef, type RefObject } from 'react'

/**
 * 文本域按内容自动增高。
 *
 * 只监听「值」不够：详情面板在宽屏下是 0 → 360px 的 grid 过渡（220ms），
 * 挂载那一帧文本域宽不到 20px，中文标题和「添加备注…」占位都会按窄宽折行，
 * scrollHeight 量出假高度并被锁死（空备注 123px、单行标题顶到 62px 上限），
 * 宽度恢复后再也没有机会重测。所以尺寸必须跟着「宽度」走：用 ResizeObserver
 * 只在取整后的 clientWidth 变化时重算；高度自身的变化会被宽度守卫挡掉，
 * 不会形成 observe → measure → observe 的自激循环。
 *
 * maxHeight 用 ref 持有最新值（备注是 40vh，随窗口高度变），窗口 resize 时
 * 直接补一次测量，不重建 observer。
 */
export function useAutoGrow(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  maxHeight: number | (() => number)
): void {
  const maxHeightRef = useRef(maxHeight)
  useLayoutEffect(() => {
    maxHeightRef.current = maxHeight
  })

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return

    const measure = () => {
      const limit =
        typeof maxHeightRef.current === 'function'
          ? maxHeightRef.current()
          : maxHeightRef.current
      element.style.height = 'auto'
      element.style.height = `${Math.min(element.scrollHeight, limit)}px`
    }

    measure()

    let lastWidth = Math.round(element.clientWidth)
    const observer = new ResizeObserver(() => {
      const width = Math.round(element.clientWidth)
      if (width === lastWidth) return
      lastWidth = width
      measure()
    })
    observer.observe(element)

    // 视口高度变化只影响上限（40vh），宽度不变，observer 不会触发。
    window.addEventListener('resize', measure)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [ref, value])
}