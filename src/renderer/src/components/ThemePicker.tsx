import { Check } from './Icon'
import { THEME_META, THEME_ORDER } from '@shared/themes'
import { themeDesc, themeLabel } from '@shared/i18n'
import { useThemeStore } from '../stores/useThemeStore'
import { useLocale } from '../stores/useLocaleStore'

// 六主题选择器：外观设置与首启欢迎页共用同一份 DOM / 选中语言，避免两处
// 各自维护一套色样。className 只负责列数（设置页 6 列，欢迎页 3×2）。
export function ThemePicker({
  className = '',
  labelledBy
}: {
  className?: string
  labelledBy?: string
}) {
  const locale = useLocale()
  const theme = useThemeStore((state) => state.theme)
  const setTheme = useThemeStore((state) => state.setTheme)

  return (
    <div
      className={`theme-picker ${className}`.trim()}
      role="group"
      aria-labelledby={labelledBy}
    >
      {THEME_ORDER.map((id) => {
        const meta = THEME_META[id]
        const selected = theme === id
        const label = themeLabel(locale, id)
        return (
          <button
            key={id}
            type="button"
            data-theme-option={id}
            aria-pressed={selected}
            aria-label={label}
            title={`${label} · ${themeDesc(locale, id)}`}
            className={`theme-option ${selected ? 'selected' : ''}`}
            onClick={() => setTheme(id)}
          >
            <span
              className="theme-swatch"
              aria-hidden="true"
              style={{ background: meta.swatch[0] }}
            >
              <span className="theme-swatch-surface" style={{ background: meta.swatch[1] }} />
              <span className="theme-swatch-dot" style={{ background: meta.swatch[2] }} />
            </span>
            {selected && (
              <span className="theme-option-check" aria-hidden="true">
                <Check size={9} strokeWidth={2.6} />
              </span>
            )}
            <span className="theme-option-name">{label}</span>
          </button>
        )
      })}
    </div>
  )
}