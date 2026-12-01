import { THEME_META } from '@shared/themes'
import { useThemeStore } from '../stores/useThemeStore'
import markDark from '../assets/polaris-mark-dark.png'
import markLight from '../assets/polaris-mark-light.png'

// 品牌标：透明背景的晶体星位图（与 build/brand/ 同源），深色主题点冰蓝版、
// 浅色主题点深蓝版。标题栏、空状态与设置「关于」共用同一份素材，
// 程序图标的底板版本另由 scripts/make-app-icon.mjs 生成。
export function PolarisMark({ size = 22 }: { size?: number }) {
  const theme = useThemeStore((state) => state.theme)
  const isDark = THEME_META[theme].family === 'dark'
  return (
    <img
      className="polaris-mark"
      src={isDark ? markDark : markLight}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  )
}